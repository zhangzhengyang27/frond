/**
 * Frond · 系统级上下文捕获（WP2-02）
 *
 * 一个热键要回答「现在能抓什么」：文件管理器选中项 → 浏览器标签 → 选中文本 →
 * 剪贴板里的 URL。每条路径失败都要给出可解释原因，并且敏感应用直接不触发。
 *
 * 安全边界：
 * - 黑名单在抓取之前判断（不是抓到再丢），命中只记日志，不读内容；
 * - 只返回路径/URL/文本，不在主进程做模型调用；
 * - 文件抓取不打开文件、不读正文（正文提取在 WP3 的 aiContext）。
 */
import { clipboard } from 'electron'
import type { AIContext } from '../../shared/aiActions'
import {
  DEFAULT_CONTEXT_CAPTURE_CONFIG,
  asUrlText,
  isBrowserApp,
  isFileManagerApp,
  matchSensitiveApp,
  normalizeContextCaptureConfig,
  type ContextCaptureConfig
} from '../../shared/contextCapture'
import { getLauncherDocStore } from '../launcher/docStore'
import { frontmostAppName, frontmostBrowserUrl } from '../modules/focusShield'
import { log } from '../services/LogService'
import { captureSelectedFiles, captureSelectedText } from './selectionCapture'

const NS = 'sys.contextCapture'

export type ContextCaptureError =
  | 'disabled'
  | 'sensitive-app'
  | 'no-context'
  | 'unsupported'
  | 'failed'

export interface CapturedContext {
  ok: boolean
  context?: AIContext
  source?: 'text' | 'file' | 'image' | 'url' | 'clipboard'
  app?: string
  note?: string
  error?: ContextCaptureError
}

export function readContextCaptureConfig(): ContextCaptureConfig {
  try {
    const doc = getLauncherDocStore().get(NS, 'config')
    return normalizeContextCaptureConfig(doc?.data)
  } catch {
    return { ...DEFAULT_CONTEXT_CAPTURE_CONFIG }
  }
}

export function writeContextCaptureConfig(
  patch: Partial<ContextCaptureConfig>
): ContextCaptureConfig {
  const next = normalizeContextCaptureConfig({
    ...readContextCaptureConfig(),
    ...patch
  })
  try {
    getLauncherDocStore().put(NS, 'config', next)
  } catch (error) {
    log.warn('contextCapture', `保存配置失败：${String(error)}`)
  }
  return next
}

function fileContext(files: Awaited<ReturnType<typeof captureSelectedFiles>>['files']): AIContext {
  const images = files.filter((file) => file.isImage)
  if (images.length === 1 && files.length === 1) {
    return { kind: 'image', path: images[0]!.path }
  }
  return {
    kind: 'file',
    paths: files.map((file) => file.path),
    names: files.map((file) => file.name)
  }
}

/**
 * 按优先级抓当前上下文。`forceText` 用于「我只想划词」的旧入口（保留原语义）。
 */
export async function captureSystemContext(
  options: { forceText?: boolean } = {}
): Promise<CapturedContext> {
  const app = await frontmostAppName()
  const config = readContextCaptureConfig()
  const matched = matchSensitiveApp(app, config.appBlacklist)
  if (matched) {
    log.info('contextCapture', `跳过敏感应用 ${app ?? '未知'}（命中 ${matched}）`)
    return { ok: false, error: 'sensitive-app', ...(app ? { app } : {}) }
  }

  if (config.enabled && !options.forceText) {
    if (isFileManagerApp(app)) {
      const selected = await captureSelectedFiles()
      if (selected.ok && selected.files.length > 0) {
        return {
          ok: true,
          context: fileContext(selected.files),
          source: selected.files.every((file) => file.isImage) ? 'image' : 'file',
          ...(app ? { app } : {}),
          note: `来自 ${app} 的 ${selected.files.length} 个选中项`
        }
      }
      if (selected.error === 'failed') {
        log.warn('contextCapture', `读取 ${app} 选中项失败`)
      }
    }

    if (isBrowserApp(app)) {
      const tab = await frontmostBrowserUrl()
      if (tab) {
        return {
          ok: true,
          context: { kind: 'url', url: tab.url, ...(app ? { title: app } : {}) },
          source: 'url',
          app: tab.app,
          note: '来自当前浏览器标签'
        }
      }
    }
  }

  const text = await captureSelectedText()
  if (text.ok && text.text) {
    const url = asUrlText(text.text)
    if (url && isBrowserApp(app)) {
      return {
        ok: true,
        context: { kind: 'url', url, ...(app ? { title: app } : {}) },
        source: 'url',
        ...(app ? { app } : {}),
        note: '从地址栏选中文本识别为 URL'
      }
    }
    return {
      ok: true,
      context: { kind: 'text', text: text.text, ...(app ? { app } : {}) },
      source: 'text',
      ...(app ? { app } : {})
    }
  }

  // 浏览器不暴露标签时的回退：用户先复制 URL，再按热键
  if (isBrowserApp(app)) {
    const clip = clipboard.readText().trim()
    const url = asUrlText(clip)
    if (url) {
      return {
        ok: true,
        context: { kind: 'url', url, ...(app ? { title: app } : {}) },
        source: 'clipboard',
        ...(app ? { app } : {}),
        note: '浏览器标签不可读，使用剪贴板里的 URL'
      }
    }
  }

  if (text.error === 'unsupported') return { ok: false, error: 'unsupported', ...(app ? { app } : {}) }
  if (text.error === 'accessibility-denied') {
    return { ok: false, error: 'failed', ...(app ? { app } : {}), note: '需要辅助功能权限' }
  }
  if (text.error === 'failed') return { ok: false, error: 'failed', ...(app ? { app } : {}) }
  return {
    ok: false,
    error: config.enabled ? 'no-context' : 'disabled',
    ...(app ? { app } : {})
  }
}
