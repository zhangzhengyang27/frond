import { clipboard } from 'electron'
import { execFile } from 'node:child_process'

/**
 * Frond · 系统级划词捕获（B1 · Quick AI 第一刀）
 *
 * 走「模拟 ⌘C → 读剪贴板 → 还原」而不是 AXSelectedText：后者在各家应用里
 * 支持参差（浏览器只给可访问性树里的文本、终端常常没有），前者是系统级
 * 复制语义，行为一致。代价是短暂占用剪贴板，所以先做全格式快照，读完立刻还原。
 *
 * macOS 上「System Events 模拟按键」需要辅助功能权限；没给时 osascript 会报
 * -1719 / not allowed assistive access，这里映射成可解释的错误码，由调用方提示。
 */

const COPY_TIMEOUT_MS = 2000
const POLL_INTERVAL_MS = 50
const POLL_ATTEMPTS = 6

export type SelectionCaptureError =
  | 'unsupported'
  | 'accessibility-denied'
  | 'no-selection'
  | 'failed'

export interface SelectionCaptureResult {
  ok: boolean
  text?: string
  error?: SelectionCaptureError
}

interface ClipboardSnapshot {
  format: string
  data: Buffer
}

function snapshotClipboard(): ClipboardSnapshot[] {
  try {
    return clipboard.availableFormats().flatMap((format) => {
      try {
        const data = clipboard.readBuffer(format)
        return data.length > 0 ? [{ format, data }] : []
      } catch {
        return []
      }
    })
  } catch {
    return []
  }
}

function restoreClipboard(snapshot: ClipboardSnapshot[]): void {
  if (snapshot.length === 0) return
  try {
    clipboard.clear()
    for (const item of snapshot) {
      try {
        clipboard.writeBuffer(item.format, item.data)
      } catch {
        /* 单个格式写不回不影响其他格式 */
      }
    }
  } catch {
    /* 恢复失败不阻塞主流程 */
  }
}

function copySelection(): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(
      'osascript',
      ['-e', 'tell application "System Events" to keystroke "c" using command down'],
      { timeout: COPY_TIMEOUT_MS },
      (error) => {
        if (error) reject(error)
        else resolve()
      }
    )
  })
}

/**
 * Windows 划词兜底：用 Windows PowerShell 的 SendKeys 模拟 Ctrl+C。
 *
 * 这比 UI Automation 覆盖更广（浏览器/Electron/Office 都吃系统复制语义），
 * 但依赖前台窗口保持焦点；提权应用会被 UIPI 拦住，此时返回 failed 由调用方提示。
 * 命令是静态的，不走 shell，避免把剪贴板内容拼进命令行。
 */
function copySelectionWindows(): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-STA',
        '-Command',
        "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('^c')"
      ],
      { timeout: COPY_TIMEOUT_MS, windowsHide: true },
      (error) => {
        if (error) reject(error)
        else resolve()
      }
    )
  })
}

/** 读取当前选中文本（macOS / Windows）；其他平台返回 unsupported */
export async function captureSelectedText(): Promise<SelectionCaptureResult> {
  const isMac = process.platform === 'darwin'
  const isWindows = process.platform === 'win32'
  if (!isMac && !isWindows) return { ok: false, error: 'unsupported' }

  const before = clipboard.readText()
  const snapshot = snapshotClipboard()

  try {
    if (isMac) await copySelection()
    else await copySelectionWindows()
  } catch (error) {
    restoreClipboard(snapshot)
    const message = error instanceof Error ? error.message : String(error)
    return {
      ok: false,
      error: isMac && /assistive|辅助功能|1002|-1719/i.test(message) ? 'accessibility-denied' : 'failed'
    }
  }

  let text = ''
  try {
    for (let i = 0; i < POLL_ATTEMPTS; i++) {
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS))
      text = clipboard.readText()
      if (text && text !== before) break
    }
  } finally {
    restoreClipboard(snapshot)
  }

  const trimmed = text.trim()
  // 剪贴板没变说明没复制到东西（选区为空 / 当前应用不响应 ⌘C）
  if (!trimmed || trimmed === before.trim()) return { ok: false, error: 'no-selection' }
  return { ok: true, text: trimmed }
}
