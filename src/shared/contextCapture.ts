/**
 * Frond · 系统级上下文捕获的共享契约（WP2-02）
 *
 * 主进程负责真正抓取（划词 / Explorer·Finder 选中文件 / 浏览器标签 / 剪贴板），
 * 渲染端只消费结果。这里放纯函数与默认值，主进程和设置页共用同一份口径，
 * 避免「默认黑名单在设置页看不到、改不到」。
 */

export interface ContextCaptureConfig {
  /** 总开关；关闭后热键仍捕获文本，但不再自动识别文件/URL（保留旧行为） */
  enabled: boolean
  /** 应用名片段黑名单；命中即跳过捕获（大小写不敏感） */
  appBlacklist: string[]
}

/** 默认不触发的应用：密码管理器、银行、终端、游戏平台（可在设置页覆盖） */
export const DEFAULT_SENSITIVE_APPS = [
  '1password',
  'bitwarden',
  'keepass',
  'lastpass',
  'dashlane',
  'enpass',
  'keychain',
  '钥匙串',
  '密码',
  'bank',
  '银行',
  '招商银行',
  '工商银行',
  '建设银行',
  '中国银行',
  '支付宝',
  'alipay',
  'terminal',
  'windowsterminal',
  'powershell',
  'cmd.exe',
  'conhost',
  'iterm',
  'warp',
  'steam',
  'epicgames',
  'battle.net'
]

export const DEFAULT_CONTEXT_CAPTURE_CONFIG: ContextCaptureConfig = {
  enabled: true,
  appBlacklist: [...DEFAULT_SENSITIVE_APPS]
}

const IMAGE_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.bmp',
  '.tif',
  '.tiff',
  '.heic'
])

/** 配置归一化：坏值不把整份配置打回默认，只修坏字段；黑名单去空去重、小写化 */
export function normalizeContextCaptureConfig(input: unknown): ContextCaptureConfig {
  if (!input || typeof input !== 'object') return { ...DEFAULT_CONTEXT_CAPTURE_CONFIG }
  const raw = input as { enabled?: unknown; appBlacklist?: unknown }
  const blacklist = Array.isArray(raw.appBlacklist)
    ? [
        ...new Set(
          raw.appBlacklist
            .filter((v): v is string => typeof v === 'string')
            .map((v) => v.trim().toLowerCase())
            .filter(Boolean)
        )
      ]
    : [...DEFAULT_SENSITIVE_APPS]
  return {
    enabled: raw.enabled !== false,
    appBlacklist: blacklist
  }
}

/** 命中返回命中的片段，便于日志说明「为什么没触发」；未命中返回 null */
export function matchSensitiveApp(appName: string | null, patterns: string[]): string | null {
  if (!appName) return null
  const lower = appName.toLowerCase()
  return patterns.find((p) => p && lower.includes(p.toLowerCase())) ?? null
}

export function isImagePath(path: string): boolean {
  const dot = path.lastIndexOf('.')
  if (dot < 0) return false
  return IMAGE_EXTENSIONS.has(path.slice(dot).toLowerCase())
}

/** 选中文本是不是一个可当作 URL 上下文的 http(s) 地址 */
export function asUrlText(text: string): string | null {
  const trimmed = text.trim()
  if (!/^https?:\/\/\S+$/i.test(trimmed)) return null
  try {
    return new URL(trimmed).toString()
  } catch {
    return null
  }
}

/** Explorer / Finder 的进程名判定（Windows explorer.exe 也承载桌面） */
export function isFileManagerApp(appName: string | null): boolean {
  if (!appName) return false
  const lower = appName.toLowerCase()
  return lower === 'explorer' || lower === 'finder' || lower === 'explorer.exe'
}

export function isBrowserApp(appName: string | null): boolean {
  if (!appName) return false
  const lower = appName.toLowerCase()
  return [
    'chrome',
    'google chrome',
    'msedge',
    'microsoft edge',
    'edge',
    'firefox',
    'brave',
    'arc',
    'vivaldi',
    'safari',
    'opera'
  ].some((name) => lower.includes(name))
}
