/**
 * Frond · 链接预览抓取与缓存（B3，主进程）
 *
 * 触发时机由用户拍板：**只在选中某条链接时抓**，输入过程中不预抓——一次查询十个字符
 * 不该打出十次请求。抓回来的 OG 数据落 `launcher_link_previews`，图落
 * `userData/link-previews/`，下次选中直接读。
 *
 * 安全面完全照 Quicklink favicon 那套（`favicon.ts`）：
 * - 只认 http(s)，先过 `isLocalTarget` 挡内网；
 * - 手动跟随重定向（最多 3 跳），**每一跳重新过内网校验**——否则外网 302 就能绕进来；
 * - DNS 钉住（`pinningAgentSelector`），防重绑定；
 * - 超时 + 体积上限，页面 1MB / 图片 2MB，超了就当没有。
 *
 * 失败不抛：返回 `status:'error'` 的空预览，渲染端照常显示「拿不到预览」而不是崩。
 */
import { app } from 'electron'
import { createHash } from 'crypto'
import { mkdirSync, writeFileSync } from 'fs'
import { join } from 'path'
import type Database from 'better-sqlite3'
import fetch from 'node-fetch'
import { database } from '../db/database'
import {
  parseLinkPreview,
  isPreviewableUrl,
  isPreviewStale,
  type LinkPreview
} from '../../shared/linkPreview'
import { isLocalTarget } from './runtime'
import { pinningAgentSelector } from './dnsPinning'

const PAGE_TIMEOUT_MS = 8_000
const IMAGE_TIMEOUT_MS = 8_000
const MAX_HTML_BYTES = 1024 * 1024
const MAX_IMAGE_BYTES = 2 * 1024 * 1024
const MAX_REDIRECTS = 3
/** 有些站（GitHub / 知乎）对没有 UA 的请求直接 403；给个诚实的自报家门 */
const USER_AGENT = 'FrondBot/0.3 (+https://github.com/zhangzhengyang27/frond)'

interface PreviewRow {
  url: string
  title: string | null
  description: string | null
  site_name: string | null
  image_path: string | null
  status: string
  fetched_at: number
}

function previewDir(): string {
  const dir = join(app.getPath('userData'), 'link-previews')
  mkdirSync(dir, { recursive: true })
  return dir
}

function hashOf(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 24)
}

/** 图片扩展名：按 content-type 猜；认不出返回 null（image:// 只放行白名单扩展名，存 .bin 等于白下） */
function extOf(contentType: string | null): string | null {
  const type = (contentType ?? '').toLowerCase()
  if (type.includes('png')) return 'png'
  if (type.includes('webp')) return 'webp'
  if (type.includes('gif')) return 'gif'
  if (type.includes('svg')) return 'svg'
  if (type.includes('jpeg') || type.includes('jpg')) return 'jpg'
  return null
}

/**
 * 手动跟随重定向：每一跳都过内网校验。
 * 返回最终响应；超跳数 / 拦到内网 / 网络错误一律 null。
 */
async function fetchFollowing(
  start: string,
  timeoutMs: number,
  maxBytes: number
): Promise<{ buffer: Buffer; contentType: string | null } | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    let target = new URL(start)
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (await isLocalTarget(target)) return null
      const res = await fetch(target, {
        signal: controller.signal as never,
        redirect: 'manual',
        agent: pinningAgentSelector(),
        headers: { 'user-agent': USER_AGENT, accept: '*/*' }
      } as never)
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location')
        if (!location) return null
        target = new URL(location, target)
        continue
      }
      if (!res.ok) return null
      const declared = Number(res.headers.get('content-length') ?? 0)
      if (declared > maxBytes) return null
      const buffer = Buffer.from(await res.arrayBuffer())
      if (buffer.length === 0 || buffer.length > maxBytes) return null
      return { buffer, contentType: res.headers.get('content-type') }
    }
    return null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

function readCache(db: Database.Database, url: string): PreviewRow | null {
  try {
    const row = db
      .prepare(
        'SELECT url, title, description, site_name, image_path, status, fetched_at FROM launcher_link_previews WHERE url = ?'
      )
      .get(url) as PreviewRow | undefined
    return row ?? null
  } catch {
    // 迁移还没跑到（首次启动的老库）也不该让预览功能炸掉
    return null
  }
}

function rowToPreview(row: PreviewRow): LinkPreview {
  const status = row.status === 'ok' || row.status === 'empty' ? row.status : 'error'
  return {
    url: row.url,
    title: row.title,
    description: row.description,
    siteName: row.site_name,
    imagePath: row.image_path,
    status,
    fetchedAt: row.fetched_at
  }
}

function writeCache(preview: LinkPreview): void {
  try {
    const db = database.maybeHandle
    if (!db) return
    db.prepare(
      `INSERT INTO launcher_link_previews (url, title, description, site_name, image_path, status, fetched_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(url) DO UPDATE SET
         title = excluded.title, description = excluded.description,
         site_name = excluded.site_name, image_path = excluded.image_path,
         status = excluded.status, fetched_at = excluded.fetched_at`
    ).run(
      preview.url,
      preview.title,
      preview.description,
      preview.siteName,
      preview.imagePath,
      preview.status,
      preview.fetchedAt
    )
  } catch (error) {
    console.warn('[linkPreview] 缓存写入失败（不影响本次显示）：', error)
  }
}

/** 下载配图到本地；失败返回 null（预览卡退化成纯文字，不影响主链路） */
async function cacheImage(imageUrl: string): Promise<string | null> {
  if (!isPreviewableUrl(imageUrl)) return null
  // 图床常常 302 到 CDN，同样按逐跳校验走
  const got = await fetchFollowing(imageUrl, IMAGE_TIMEOUT_MS, MAX_IMAGE_BYTES)
  if (!got) return null
  const ext = extOf(got.contentType)
  if (!ext) return null
  try {
    const path = join(previewDir(), `img-${hashOf(imageUrl)}.${ext}`)
    writeFileSync(path, got.buffer)
    return path
  } catch {
    return null
  }
}

/**
 * 取一条链接的预览（带缓存）。
 * 不支持 / 拦到内网 / 抓不到 → 返回 null 或 `status:'error'` 的空预览，永不抛。
 */
export async function getLinkPreview(rawUrl: string): Promise<LinkPreview | null> {
  const url = typeof rawUrl === 'string' ? rawUrl.trim() : ''
  if (!isPreviewableUrl(url)) return null

  const db = database.maybeHandle
  if (db) {
    const cached = readCache(db, url)
    if (cached && !isPreviewStale(cached.fetched_at, rowToPreview(cached).status)) {
      return rowToPreview(cached)
    }
  }

  const page = await fetchFollowing(url, PAGE_TIMEOUT_MS, MAX_HTML_BYTES)
  if (!page) {
    const failed: LinkPreview = {
      url,
      title: null,
      description: null,
      siteName: null,
      imagePath: null,
      status: 'error',
      fetchedAt: Date.now()
    }
    writeCache(failed)
    return failed
  }

  const html = page.buffer.toString('utf8')
  const meta = parseLinkPreview(html, url)
  const hasContent = Boolean(meta.title || meta.description || meta.siteName || meta.imageUrl)
  const imagePath = meta.imageUrl ? await cacheImage(meta.imageUrl) : null
  const preview: LinkPreview = {
    url,
    title: meta.title,
    description: meta.description,
    siteName: meta.siteName,
    imagePath,
    status: hasContent ? 'ok' : 'empty',
    fetchedAt: Date.now()
  }
  writeCache(preview)
  return preview
}
