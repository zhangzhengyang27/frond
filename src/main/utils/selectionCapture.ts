import { clipboard } from 'electron'
import { execFile } from 'node:child_process'
import { basename } from 'node:path'
import { clipboardHistory } from '../services/ClipboardHistoryService'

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
  'unsupported' | 'accessibility-denied' | 'no-selection' | 'failed'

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
  // 模拟复制会短暂改写剪贴板；先让历史轮询停手，还原后再对齐指纹
  clipboardHistory.suppressHistory(4000)

  try {
    if (isMac) await copySelection()
    else await copySelectionWindows()
  } catch (error) {
    restoreClipboard(snapshot)
    clipboardHistory.resyncFingerprints()
    const message = error instanceof Error ? error.message : String(error)
    return {
      ok: false,
      error:
        isMac && /assistive|辅助功能|1002|-1719/i.test(message) ? 'accessibility-denied' : 'failed'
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
    clipboardHistory.resyncFingerprints()
  }

  const trimmed = text.trim()
  // 剪贴板没变说明没复制到东西（选区为空 / 当前应用不响应 ⌘C）
  if (!trimmed || trimmed === before.trim()) return { ok: false, error: 'no-selection' }
  return { ok: true, text: trimmed }
}

/** Finder / Explorer 里选中的文件（WP2-02） */
export interface SelectedFile {
  path: string
  name: string
  isFolder: boolean
  isImage: boolean
}

export interface SelectionFilesResult {
  ok: boolean
  files: SelectedFile[]
  error?: 'unsupported' | 'no-selection' | 'failed'
}

const IMAGE_EXT = /\.(png|jpe?g|webp|gif|bmp|tiff?|heic)$/i

const WINDOWS_EXPLORER_SCRIPT = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = "Stop"
$shell = New-Object -ComObject Shell.Application
$selected = @()
foreach ($w in @($shell.Windows())) {
  try {
    if ($w.Document -and $w.Document.SelectedItems) {
      foreach ($item in @($w.Document.SelectedItems())) {
        $selected += [pscustomobject]@{ path = [string]$item.Path; folder = [bool]$item.IsFolder }
      }
    }
  } catch {}
}
if ($selected.Count -eq 0) { "" } else { $selected | ConvertTo-Json -Compress }
`

const FINDER_SELECTION_SCRIPT = `
tell application "Finder"
  set out to ""
  repeat with f in (get selection)
    try
      set p to POSIX path of (f as alias)
      set t to "file"
      if class of f is folder then set t to "folder"
      set out to out & t & tab & p & linefeed
    end try
  end repeat
  return out
end tell
`

function execFileText(file: string, args: string[], timeout = 3000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout, windowsHide: true }, (error, stdout) => {
      if (error) reject(error)
      else resolve(String(stdout))
    })
  })
}

function toSelectedFile(path: string, isFolder: boolean): SelectedFile {
  return {
    path,
    name: basename(path) || path,
    isFolder,
    isImage: !isFolder && IMAGE_EXT.test(path)
  }
}

/**
 * 读取当前文件管理器（macOS Finder / Windows Explorer）的选中项。
 * 只在对应应用为前台时才有意义；无选中返回 no-selection，而不是空成功。
 */
export async function captureSelectedFiles(): Promise<SelectionFilesResult> {
  if (process.platform === 'darwin') {
    try {
      const out = await execFileText('osascript', ['-e', FINDER_SELECTION_SCRIPT])
      const files = out
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .flatMap((line) => {
          const [kind, ...rest] = line.split('\t')
          const path = rest.join('\t')
          return path ? [toSelectedFile(path, kind === 'folder')] : []
        })
      return files.length > 0
        ? { ok: true, files }
        : { ok: false, files: [], error: 'no-selection' }
    } catch {
      return { ok: false, files: [], error: 'failed' }
    }
  }

  if (process.platform === 'win32') {
    try {
      const out = await execFileText('powershell.exe', [
        '-NoProfile',
        '-NonInteractive',
        '-STA',
        '-Command',
        WINDOWS_EXPLORER_SCRIPT
      ])
      const raw = out.trim()
      if (!raw) return { ok: false, files: [], error: 'no-selection' }
      const parsed = JSON.parse(raw) as
        { path?: unknown; folder?: unknown } | Array<{ path?: unknown; folder?: unknown }>
      const rows = Array.isArray(parsed) ? parsed : [parsed]
      const files = rows.flatMap((row) =>
        typeof row.path === 'string' && row.path
          ? [toSelectedFile(row.path, row.folder === true)]
          : []
      )
      return files.length > 0
        ? { ok: true, files }
        : { ok: false, files: [], error: 'no-selection' }
    } catch {
      return { ok: false, files: [], error: 'failed' }
    }
  }

  return { ok: false, files: [], error: 'unsupported' }
}
