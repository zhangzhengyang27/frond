/**
 * Frond · 链接预览的解析层（B3，纯函数）
 *
 * 只做「从一段 HTML 里抠出能显示的东西」：标题 / 描述 / 站点名 / 配图。
 * 不做网络、不碰磁盘、不抛错——抓取与缓存都在主进程（`main/launcher/linkPreview.ts`），
 * 解析单独放这里是为了能拿真实页面片段当单测样本。
 *
 * 优先级与 Raycast / Slack 那类 unfurl 一致：OG → Twitter Card → 原生 title/meta。
 * 解析不出来的字段一律 null，让调用方决定「空着」还是「整张卡不显示」。
 */

export interface LinkPreviewMeta {
  title: string | null
  description: string | null
  siteName: string | null
  /** 已按 baseUrl 解析成绝对地址；非 http(s) 的一律丢弃 */
  imageUrl: string | null
}

/** 存进 `launcher_link_previews` 并回给渲染端的样子（B3） */
export interface LinkPreview {
  url: string
  title: string | null
  description: string | null
  siteName: string | null
  /** 本机绝对路径（图落在 userData/link-previews/）；渲染端用 `image://` 显示 */
  imagePath: string | null
  /**
   * ok = 有内容；empty = 页面能打开但没元数据（也要缓存，否则没有 OG 的站点被罚最重）；
   * error = 抓取失败（短 TTL，过几分钟允许重试）
   */
  status: 'ok' | 'empty' | 'error'
  fetchedAt: number
}

/** 成功（ok/empty）缓存 7 天；失败 10 分钟——失败很可能是临时网络/风控 */
export const PREVIEW_TTL_MS = 7 * 24 * 60 * 60 * 1000
export const PREVIEW_ERROR_TTL_MS = 10 * 60 * 1000

/** 缓存是否过期（纯函数，便于钉住「失败不长期钉死」这条） */
export function isPreviewStale(
  fetchedAt: number,
  status: LinkPreview['status'],
  now: number = Date.now()
): boolean {
  if (!Number.isFinite(fetchedAt) || fetchedAt <= 0) return true
  const ttl = status === 'error' ? PREVIEW_ERROR_TTL_MS : PREVIEW_TTL_MS
  // 时钟回拨（now < fetchedAt）当作过期：宁可重抓一次，也不要永远不更新
  return now - fetchedAt >= ttl || now < fetchedAt
}

/** 这条链接值不值得抓预览：只认 http(s)，其余（file:/data:/javascript:）一律不碰 */
export function isPreviewableUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > MAX_URL) return false
  try {
    const url = new URL(trimmed)
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

const MAX_TITLE = 200
const MAX_DESCRIPTION = 400
const MAX_SITE = 80
const MAX_URL = 2048

/** 常见 HTML 实体：链接预览这块只需要这几个，上完整解码表反而容易解错 */
function decodeEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16)
      return Number.isFinite(code) ? String.fromCodePoint(code) : ''
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10)
      return Number.isFinite(code) ? String.fromCodePoint(code) : ''
    })
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}

function clean(value: string | undefined | null, max: number): string | null {
  if (typeof value !== 'string') return null
  // 标签残渣（有些站把 <b> 塞进 og:description）+ 连续空白压成一个空格
  const text = decodeEntities(value.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
  if (!text) return null
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

/** 解析单个 meta 标签的属性（`property="og:title"` / `content='…'` 都能读） */
function parseAttrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {}
  const re = /([a-zA-Z_:][\w:.-]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g
  let m: RegExpExecArray | null
  while ((m = re.exec(tag))) {
    const name = m[1]!.toLowerCase()
    if (name === 'content' || name === 'property' || name === 'name') {
      out[name] = decodeEntities(m[3] ?? m[4] ?? m[5] ?? '')
    }
  }
  return out
}

function toAbsoluteImage(raw: string | undefined, baseUrl: string): string | null {
  if (!raw) return null
  try {
    const resolved = new URL(raw, baseUrl)
    // 预览图只认 http(s)：`data:` 会变成巨大的内联串，`file:` 是本地文件探测
    if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') return null
    const href = resolved.toString()
    return href.length > MAX_URL ? null : href
  } catch {
    return null
  }
}

export function parseLinkPreview(html: string, baseUrl: string): LinkPreviewMeta {
  const empty: LinkPreviewMeta = { title: null, description: null, siteName: null, imageUrl: null }
  if (typeof html !== 'string' || html.length === 0) return empty

  // property / name → content。同键后者覆盖前者（页面里重复声明时以最后一次为准）
  const metas: Record<string, string> = {}
  const tagRe = /<meta\b[^>]*>/gi
  let tag: RegExpExecArray | null
  while ((tag = tagRe.exec(html))) {
    const attrs = parseAttrs(tag[0])
    const key = (attrs.property ?? attrs.name ?? '').trim().toLowerCase()
    const content = attrs.content
    if (key && typeof content === 'string') metas[key] = content
  }

  const pick = (...keys: string[]): string | undefined => {
    for (const k of keys) {
      const v = metas[k]
      if (typeof v === 'string' && v.trim() !== '') return v
    }
    return undefined
  }

  // 原生 <title>：只在没有 og:title 时兜底，取第一个
  const nativeTitle = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]

  return {
    title: clean(pick('og:title', 'twitter:title') ?? nativeTitle, MAX_TITLE),
    description: clean(
      pick('og:description', 'twitter:description', 'description'),
      MAX_DESCRIPTION
    ),
    siteName: clean(pick('og:site_name', 'application-name'), MAX_SITE),
    imageUrl: toAbsoluteImage(
      pick('og:image', 'og:image:url', 'twitter:image', 'twitter:image:src'),
      baseUrl
    )
  }
}
