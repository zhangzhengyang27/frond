/**
 * Frond · AI 上下文内容提取（WP3-01）
 *
 * 把「路径 / URL / 图片」变成模型真的能读的正文：
 * - 文件：文本扩展名 + 2MB 上限；二进制/PDF/docx 明确“仅元数据”；
 * - URL：netGuard + DNS pinning + 逐跳重定向校验，1MB / 8s；
 * - 图片：优先已有 OCR 文本，没有才跑一次 tesseract（20s 上限）；
 * - 所有结果统一 3000 字截断，并带 sources 供 UI 追溯。
 *
 * 失败不抛：返回 hasBody=false 的降级结果，让面板显示“仅元数据/未抓正文”。
 */
import { promises as fs } from 'node:fs'
import { basename, extname } from 'node:path'
import fetch from 'node-fetch'
import type { AIContext } from '../../../shared/aiActions'
import {
  DEFAULT_EXTRACT_MAX_CHARS,
  type AIContextSource,
  type ExtractedContext
} from '../../../shared/aiContext'
import { isLocalTarget } from '../../launcher/runtime'
import { pinningAgentSelector } from '../../launcher/dnsPinning'

const MAX_FILE_BYTES = 2 * 1024 * 1024
const MAX_URL_BYTES = 1024 * 1024
const URL_TIMEOUT_MS = 8000
const MAX_REDIRECTS = 5
const OCR_TIMEOUT_MS = 20000
const USER_AGENT = 'FrondBot/0.3 (+https://github.com/zhangzhengyang27/frond)'

const TEXT_EXT = new Set([
  '.txt',
  '.md',
  '.markdown',
  '.json',
  '.jsonc',
  '.yaml',
  '.yml',
  '.toml',
  '.ini',
  '.env',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.py',
  '.go',
  '.rs',
  '.java',
  '.kt',
  '.c',
  '.h',
  '.cpp',
  '.hpp',
  '.cs',
  '.rb',
  '.php',
  '.swift',
  '.css',
  '.scss',
  '.less',
  '.html',
  '.htm',
  '.xml',
  '.sql',
  '.sh',
  '.ps1',
  '.bat',
  '.log',
  '.csv'
])

const UNSUPPORTED_DOC_EXT = new Set(['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx'])

export interface ExtractOptions {
  maxChars?: number
}

function limitText(
  text: string,
  maxChars: number
): { text: string; truncated: boolean; originalChars: number } {
  const originalChars = text.length
  if (originalChars <= maxChars) return { text, truncated: false, originalChars }
  return {
    text: `${text.slice(0, maxChars)}\n…（已截断，原文 ${originalChars} 字）`,
    truncated: true,
    originalChars
  }
}

/** 数字实体越界（&#99999999; / &#x110000;）时 String.fromCodePoint 会抛 RangeError */
function codePointChar(code: number): string {
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
}

function decodeEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => codePointChar(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec: string) => codePointChar(Number.parseInt(dec, 10)))
}

/** 无 DOM 依赖的正文提取：够读网页，不追求完整 HTML 解析 */
export function htmlToText(html: string): { title: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  const title = titleMatch
    ? decodeEntities(titleMatch[1] ?? '')
        .replace(/\s+/g, ' ')
        .trim()
    : ''
  const body = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
  const text = decodeEntities(body)
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim()
  return { title, text }
}

function isProbablyBinary(buffer: Buffer): boolean {
  const sample = buffer.subarray(0, 8000)
  return sample.includes(0)
}

async function extractFile(
  path: string
): Promise<{ text: string; source: AIContextSource; hasBody: boolean; note?: string }> {
  const source: AIContextSource = { kind: 'file', label: basename(path), detail: path }
  try {
    const stat = await fs.stat(path)
    if (stat.isDirectory()) {
      const entries = await fs.readdir(path, { withFileTypes: true })
      const lines = entries
        .slice(0, 30)
        .map((entry) => `${entry.isDirectory() ? '[目录]' : '[文件]'} ${entry.name}`)
      return {
        text: `文件夹：${path}\n${lines.join('\n')}${entries.length > 30 ? `\n…共 ${entries.length} 项` : ''}`,
        source,
        hasBody: true,
        ...(entries.length > 30
          ? { note: `文件夹较大，只列前 30 项（共 ${entries.length} 项）` }
          : {})
      }
    }
    if (stat.size > MAX_FILE_BYTES) {
      return {
        text: `文件：${path}\n大小：${Math.round(stat.size / 1024)} KB`,
        source,
        hasBody: false,
        note: '文件超过 2MB，只发送元数据'
      }
    }
    const ext = extname(path).toLowerCase()
    if (UNSUPPORTED_DOC_EXT.has(ext)) {
      return {
        text: `文件：${path}\n类型：${ext.slice(1)}\n大小：${Math.round(stat.size / 1024)} KB`,
        source,
        hasBody: false,
        note: '暂不支持读取该文档正文，只发送文件元数据'
      }
    }
    if (!TEXT_EXT.has(ext)) {
      return {
        text: `文件：${path}\n类型：${ext || '未知'}\n大小：${Math.round(stat.size / 1024)} KB`,
        source,
        hasBody: false,
        note: '非文本文件，只发送元数据'
      }
    }
    const buffer = await fs.readFile(path)
    if (isProbablyBinary(buffer)) {
      return {
        text: `文件：${path}\n大小：${Math.round(stat.size / 1024)} KB`,
        source,
        hasBody: false,
        note: '文件看起来是二进制，只发送元数据'
      }
    }
    const raw = buffer.toString('utf-8')
    return {
      text: `文件：${path}\n\n${raw}`,
      source,
      hasBody: true
    }
  } catch (error) {
    return {
      text: `文件：${path}`,
      source,
      hasBody: false,
      note: `读取失败：${error instanceof Error ? error.message : String(error)}`
    }
  }
}

/** 不读正文的响应也要释放连接：cancel/destroy/resume 三选一（兼容 node-fetch 与测试 mock） */
function discardResponse(res: unknown): void {
  const body = (
    res as {
      body?: { cancel?: () => Promise<void>; destroy?: () => void; resume?: () => void } | null
    }
  )?.body
  try {
    if (body?.cancel) void body.cancel().catch(() => undefined)
    else if (body?.destroy) body.destroy()
    else body?.resume?.()
  } catch {
    /* ignore */
  }
}

/**
 * 读取响应体并限制上限：优先流式消费，超过上限立即销毁流返回 null。
 * 不能先 arrayBuffer() 再判断大小——没有 Content-Length 的 chunked 大响应
 * 会先整包读进内存，1MB 预算形同虚设。（测试 mock 没有 body 时回退 arrayBuffer）
 */
async function readCappedBody(res: unknown, maxBytes: number): Promise<Buffer | null> {
  type StreamBody = AsyncIterable<Buffer | Uint8Array> & { destroy?: () => void }
  const body = (res as { body?: StreamBody | null }).body
  if (body && typeof body[Symbol.asyncIterator] === 'function') {
    const chunks: Buffer[] = []
    let total = 0
    try {
      for await (const chunk of body) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
        total += buf.length
        if (total > maxBytes) {
          body.destroy?.()
          return null
        }
        chunks.push(buf)
      }
    } catch {
      return null
    }
    return total === 0 ? null : Buffer.concat(chunks, total)
  }
  const raw = await (res as { arrayBuffer(): Promise<ArrayBuffer | Buffer> }).arrayBuffer()
  const buffer = Buffer.isBuffer(raw) ? raw : Buffer.from(raw)
  return buffer.length === 0 || buffer.length > maxBytes ? null : buffer
}

async function fetchPage(url: string): Promise<{ html: string; finalUrl: string } | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), URL_TIMEOUT_MS)
  try {
    let target = new URL(url)
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (await isLocalTarget(target)) return null
      const res = await fetch(target, {
        signal: controller.signal as never,
        redirect: 'manual',
        agent: pinningAgentSelector(),
        headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml' }
      } as never)
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location')
        discardResponse(res)
        if (!location) return null
        target = new URL(location, target)
        continue
      }
      if (!res.ok) {
        discardResponse(res)
        return null
      }
      const type = (res.headers.get('content-type') ?? '').toLowerCase()
      if (type && !type.includes('text/html') && !type.includes('text/plain')) {
        discardResponse(res)
        return null
      }
      const declared = Number(res.headers.get('content-length') ?? 0)
      if (declared > MAX_URL_BYTES) {
        discardResponse(res)
        return null
      }
      const buffer = await readCappedBody(res, MAX_URL_BYTES)
      if (!buffer) return null
      return { html: buffer.toString('utf-8'), finalUrl: target.toString() }
    }
    return null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function ocrImage(path: string): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | null = null
  let worker: { terminate: () => Promise<unknown> } | null = null
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      // 超时后主动终止后台 worker，避免识别继续跑到结束白白占 CPU
      void worker?.terminate().catch(() => undefined)
      reject(new Error('OCR 超时'))
    }, OCR_TIMEOUT_MS)
  })
  const run = async (): Promise<string> => {
    const { createWorker } = await import('tesseract.js')
    const w = await createWorker('chi_sim+eng')
    worker = w
    try {
      const { data } = await w.recognize(path)
      return (data.text ?? '').trim()
    } finally {
      await w.terminate().catch(() => undefined)
    }
  }
  try {
    return await Promise.race([run(), timeout])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

async function extractUrl(
  url: string,
  title: string | undefined,
  maxChars: number
): Promise<Pick<ExtractedContext, 'text' | 'sources' | 'hasBody'> & { note?: string }> {
  const source: AIContextSource = { kind: 'url', label: title || url, detail: url }
  const page = await fetchPage(url)
  if (!page) {
    return {
      text: `${title ? `${title}\n` : ''}${url}`,
      sources: [source],
      hasBody: false,
      note: '未抓取网页正文（网络失败、超时或被 SSRF 守卫拦截），只发送标题和 URL'
    }
  }
  const parsed = htmlToText(page.html)
  const body = parsed.text
  if (!body) {
    return {
      text: `${parsed.title || title || url}\n${url}`,
      sources: [{ ...source, label: parsed.title || title || url }],
      hasBody: false,
      note: '页面没有可读正文，只发送标题和 URL'
    }
  }
  return {
    text: `网页：${parsed.title || title || url}\n${page.finalUrl}\n\n${limitText(body, maxChars).text}`,
    sources: [{ ...source, label: parsed.title || title || url, detail: page.finalUrl }],
    hasBody: true
  }
}

/** 主入口：永不抛；失败给 hasBody=false + note */
export async function extractContext(
  context: AIContext,
  options: ExtractOptions = {}
): Promise<ExtractedContext> {
  const maxChars = Math.max(200, Math.min(options.maxChars ?? DEFAULT_EXTRACT_MAX_CHARS, 200_000))
  let text = ''
  let sources: AIContextSource[] = []
  let hasBody = false
  let note: string | undefined

  if (context.kind === 'text') {
    text = context.text
    sources = [{ kind: 'text', label: context.app ? `选中文本 · ${context.app}` : '选中文本' }]
    hasBody = true
  } else if (context.kind === 'note') {
    text = context.selection ?? context.text
    sources = [{ kind: 'note', label: context.title || '笔记', detail: context.noteId }]
    hasBody = true
  } else if (context.kind === 'clipboard') {
    if (context.contentType === 'file' && context.paths?.length) {
      const parts: string[] = []
      for (const path of context.paths) {
        const file = await extractFile(path)
        parts.push(file.text)
        sources.push(file.source)
        hasBody = hasBody || file.hasBody
        if (file.note) note = file.note
      }
      text = parts.join('\n\n')
    } else if (context.contentType === 'image') {
      text = context.ocrText?.trim() ?? ''
      sources = [
        {
          kind: 'image',
          label: '剪贴板图片',
          ...(context.imagePath ? { detail: context.imagePath } : {})
        }
      ]
      if (!text && context.imagePath) {
        try {
          text = await ocrImage(context.imagePath)
          hasBody = !!text
          if (!text) note = '图片里没有识别到文字'
        } catch (error) {
          note = `OCR 失败：${error instanceof Error ? error.message : String(error)}`
        }
      } else {
        hasBody = !!text
      }
    } else {
      text = context.text ?? ''
      sources = [{ kind: 'clipboard', label: '剪贴板文本' }]
      hasBody = !!text
    }
  } else if (context.kind === 'file') {
    const parts: string[] = []
    for (const path of context.paths) {
      const file = await extractFile(path)
      parts.push(file.text)
      sources.push(file.source)
      hasBody = hasBody || file.hasBody
      if (file.note) note = file.note
    }
    text = parts.join('\n\n')
  } else if (context.kind === 'url') {
    const url = await extractUrl(context.url, context.title, maxChars)
    text = url.text
    sources = url.sources
    hasBody = url.hasBody
    note = url.note
  } else if (context.kind === 'image') {
    text = context.ocrText?.trim() ?? ''
    sources = [{ kind: 'image', label: basename(context.path), detail: context.path }]
    if (!text) {
      try {
        text = await ocrImage(context.path)
        if (!text) note = '图片里没有识别到文字'
      } catch (error) {
        note = `OCR 失败：${error instanceof Error ? error.message : String(error)}`
      }
    }
    hasBody = !!text
  }

  const limited = limitText(text, maxChars)
  return {
    kind: context.kind,
    text: limited.text,
    sources,
    truncated: limited.truncated,
    hasBody,
    ...(note ? { note } : {}),
    originalChars: limited.originalChars,
    maxChars
  }
}
