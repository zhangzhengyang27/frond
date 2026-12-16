import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  isLocalTarget: vi.fn()
}))

vi.mock('node-fetch', () => ({ default: mocks.fetch }))
vi.mock('../../../launcher/runtime', () => ({ isLocalTarget: mocks.isLocalTarget }))
vi.mock('../../../launcher/dnsPinning', () => ({ pinningAgentSelector: () => undefined }))

import { extractContext, htmlToText } from '../extract'

const dir = mkdtempSync(join(tmpdir(), 'frond-extract-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

function response(body: string, contentType = 'text/html', status = 200): unknown {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: {
      get: (key: string) => {
        const lower = key.toLowerCase()
        if (lower === 'content-type') return contentType
        if (lower === 'content-length') return String(Buffer.byteLength(body))
        return null
      }
    },
    arrayBuffer: async () => Buffer.from(body)
  }
}

describe('htmlToText', () => {
  it('提取标题并去掉脚本/样式/标签', () => {
    const parsed = htmlToText(`
      <html><head><title>测试 &amp; 页面</title>
      <style>body{color:red}</style></head>
      <body><script>alert(1)</script><h1>标题</h1><p>第一段&nbsp;文字</p><p>第二段</p></body></html>
    `)
    expect(parsed.title).toBe('测试 & 页面')
    expect(parsed.text).toContain('标题')
    expect(parsed.text).toContain('第一段 文字')
    expect(parsed.text).toContain('第二段')
    expect(parsed.text).not.toContain('alert')
    expect(parsed.text).not.toContain('color:red')
  })

  it('越界的数字实体不抛异常，直接丢弃', () => {
    expect(() =>
      htmlToText('<title>a&#99999999;b</title><p>x&#x110000;y&#128512;z</p>')
    ).not.toThrow()
    const parsed = htmlToText('<p>a&#99999999;b&#x110000;c&#128512;d</p>')
    expect(parsed.text).toContain('abc😀d')
  })
})

describe('extractContext', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.isLocalTarget.mockResolvedValue(false)
  })

  it('文本文件读取正文并带来源', async () => {
    const file = join(dir, 'note.md')
    writeFileSync(file, '# 标题\n正文内容', 'utf-8')
    const result = await extractContext({ kind: 'file', paths: [file], names: ['note.md'] })
    expect(result.hasBody).toBe(true)
    expect(result.text).toContain('正文内容')
    expect(result.sources[0]).toMatchObject({ kind: 'file', label: 'note.md', detail: file })
    expect(result.truncated).toBe(false)
  })

  it('超过 3000 字截断并标记', async () => {
    const file = join(dir, 'long.txt')
    writeFileSync(file, 'a'.repeat(4000), 'utf-8')
    const result = await extractContext({ kind: 'file', paths: [file] })
    expect(result.truncated).toBe(true)
    expect(result.originalChars).toBeGreaterThan(4000)
    expect(result.text).toContain('已截断')
  })

  it('二进制与 PDF 只返回元数据，不假装读过', async () => {
    const bin = join(dir, 'a.bin')
    writeFileSync(bin, Buffer.from([0, 1, 2, 3]))
    const pdf = join(dir, 'a.pdf')
    writeFileSync(pdf, '%PDF-1.4')
    const binResult = await extractContext({ kind: 'file', paths: [bin] })
    const pdfResult = await extractContext({ kind: 'file', paths: [pdf] })
    expect(binResult.hasBody).toBe(false)
    expect(binResult.note).toContain('非文本')
    expect(pdfResult.hasBody).toBe(false)
    expect(pdfResult.note).toContain('不支持')
  })

  it('URL 抓取成功：正文 + 最终地址', async () => {
    mocks.fetch.mockResolvedValue(response('<title>示例</title><p>网页正文</p>'))
    const result = await extractContext({ kind: 'url', url: 'https://example.com/a' })
    expect(result.hasBody).toBe(true)
    expect(result.text).toContain('网页正文')
    expect(result.sources[0]).toMatchObject({
      kind: 'url',
      label: '示例',
      detail: 'https://example.com/a'
    })
    expect(result.note).toBeUndefined()
  })

  it('URL 逐跳校验：302 后再请求一次，最终 200', async () => {
    mocks.fetch
      .mockResolvedValueOnce({
        ...(response('', 'text/html', 302) as object),
        headers: { get: (key: string) => (key.toLowerCase() === 'location' ? '/next' : null) }
      })
      .mockResolvedValueOnce(response('<title>跳转后</title><p>正文</p>'))
    const result = await extractContext({ kind: 'url', url: 'https://example.com/a' })
    expect(mocks.isLocalTarget).toHaveBeenCalledTimes(2)
    expect(result.hasBody).toBe(true)
    expect(result.text).toContain('正文')
  })

  it('URL 正文流式读取：超过 1MB 上限立即中止，不把整包读进内存', async () => {
    let pulled = 0
    const body = {
      async *[Symbol.asyncIterator]() {
        pulled++
        yield Buffer.alloc(700 * 1024, 97)
        pulled++
        yield Buffer.alloc(700 * 1024, 97)
        pulled++
        yield Buffer.alloc(16, 97)
      }
    }
    mocks.fetch.mockResolvedValue({
      status: 200,
      ok: true,
      headers: {
        get: (key: string) => (key.toLowerCase() === 'content-type' ? 'text/html' : null)
      },
      body
    })
    const result = await extractContext({ kind: 'url', url: 'https://example.com/big' })
    expect(result.hasBody).toBe(false)
    expect(result.note).toContain('未抓取网页正文')
    // 第二块读完已超限：第三块不应再被拉取
    expect(pulled).toBe(2)
  })

  it('URL 失败：只给标题和地址，并明确未抓正文', async () => {
    mocks.fetch.mockRejectedValue(new Error('network down'))
    const result = await extractContext({
      kind: 'url',
      url: 'https://example.com/x',
      title: '示例页'
    })
    expect(result.hasBody).toBe(false)
    expect(result.text).toContain('示例页')
    expect(result.note).toContain('未抓取网页正文')
  })

  it('内网目标在请求前被拦截', async () => {
    mocks.isLocalTarget.mockResolvedValue(true)
    const result = await extractContext({ kind: 'url', url: 'http://127.0.0.1/admin' })
    expect(mocks.fetch).not.toHaveBeenCalled()
    expect(result.hasBody).toBe(false)
  })

  it('图片已有 OCR 文本时不再跑 OCR', async () => {
    const result = await extractContext({
      kind: 'image',
      path: '/tmp/a.png',
      ocrText: '图里的字'
    })
    expect(result.hasBody).toBe(true)
    expect(result.text).toBe('图里的字')
  })
})
