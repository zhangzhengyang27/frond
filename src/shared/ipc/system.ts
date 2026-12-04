/**
 * IPC 契约 · 截图 OCR / 录制设置 / 系统 / 剪贴板 / 专注（2026-12-02 自 ipc-contract.ts 拆出，C3-6）
 */
import type {
  ClipboardHistoryItem,
  FrondSystemInfo,
  HardwareInfo,
  NotificationOptions,
  NotificationType
} from './contract-types'
import type { ClipboardItemKind } from '../wire/system'

export interface SystemIpc {
  // ─────────── 截图库 OCR 索引（shotidx:*）与录制设置（recording-settings:*）───────────
  'shotidx:status': {
    req: void
    res: { total: number; pending: number; done: number; failed: number; scanning: boolean }
  }
  'shotidx:scan': {
    req: void
    res: { success: true; added: number } | { success: false; error: string }
  }
  'shotidx:search': {
    /** 胶囊搜索框传来的都是未校验值，handler 内保留 typeof 守卫（渲染端可被攻陷） */
    req: { query?: string; ensure?: boolean }
    res: {
      success: true
      items: Array<{
        filePath: string
        fileName: string
        fileSize: number
        mtime: number
        capturedAt: number
        ocrStatus: 'pending' | 'done' | 'failed'
        ocrText: string | null
      }>
    }
  }
  'shotidx:pastePath': {
    req: { filePath: string }
    res: { ok: boolean; error?: string } | { ok: false; error: string }
  }
  'shotidx:pasteLatest': {
    req: void
    res: { ok: boolean; error?: string }
  }

  // ─────────── 系统信息 / 通知 / 剪贴板历史 / 悬浮窗 / 专注屏蔽 ───────────
  // 两个同名不同义的 SystemInfo（系统路径信息 vs 硬件信息）必须分别起别名，
  // 否则这里 import 会撞名（此前 d.ts 靠手抄一份 HardwareInfo 绕开，抄丢过字段）。
  'system:info': { req: void; res: FrondSystemInfo }
  'system:hardware': { req: void; res: HardwareInfo }
  'system:openPath': { req: { p: string }; res: boolean }
  /** WP2-01：在 Finder / Explorer 中定位文件（路径守卫与 openPath 相同） */
  'system:showItemInFolder': { req: { p: string }; res: boolean }
  'system:openExternal': { req: { url: string }; res: boolean }
  'system:frontmostApp': { req: void; res: string | null }

  'notification:show': {
    req: { type: NotificationType; title: string; body: string; options?: NotificationOptions }
    res: number
  }
  'notification:pomodoro': {
    req: { type: 'start' | 'break' | 'complete' | 'pause' | 'remind'; message?: string }
    res: number
  }
  'notification:recording': {
    req: { type: 'start' | 'stop' | 'error'; message?: string }
    res: number
  }
  'notification:info': {
    req: { title: string; body: string; options?: NotificationOptions }
    res: number
  }
  'notification:success': {
    req: { title: string; body: string; options?: NotificationOptions }
    res: number
  }
  'notification:warning': {
    req: { title: string; body: string; options?: NotificationOptions }
    res: number
  }
  'notification:error': {
    req: { title: string; body: string; options?: NotificationOptions }
    res: number
  }
  'notification:close': { req: { id: number }; res: void }
  'notification:closeAll': { req: void; res: void }

  'cliphist:list': { req: void; res: ClipboardHistoryItem[] }
  /** P-3：置顶条目最小投影（空态建议；主进程内 filter+截断） */
  'cliphist:listPinned': {
    req: { limit?: number }
    res: Array<{ id: string; kind: ClipboardItemKind; title: string }>
  }
  /** B53-3a：主进程侧搜索（根搜索每击键）——最小投影，不整包发全文历史 */
  'cliphist:search': {
    req: { query: string; limit?: number }
    res: Array<{
      id: string
      kind: ClipboardHistoryItem['kind']
      text?: string
      firstPath?: string
      keywords?: string[]
    }>
  }
  'cliphist:copy': { req: { id: string }; res: boolean }
  'cliphist:remove': { req: { id: string }; res: boolean }
  'cliphist:clear': { req: void; res: boolean }
  'cliphist:togglePin': { req: { id: string }; res: boolean }
  'cliphist:setKeywords': { req: { id: string; keywords: string[] }; res: boolean }
  'cliphist:getEnabled': { req: void; res: { enabled: boolean; supported: boolean } }
  'cliphist:setEnabled': {
    req: { on: boolean }
    res: { enabled: boolean; supported: boolean }
  }
  'cliphist:getBlockedApps': { req: void; res: string[] }
  'cliphist:setBlockedApps': { req: { apps: string[] }; res: string[] }
  'cliphist:startPasteSequence': {
    req: { id: string }
    res: { ok: boolean; count?: number; error?: string }
  }
  'cliphist:pasteNext': { req: void; res: { ok: boolean; hasMore: boolean; error?: string } }
  'cliphist:decodeQr': { req: { id: string }; res: { ok: boolean; text?: string; error?: string } }
  'cliphist:pasteBack': { req: { id: string }; res: { ok: boolean; error?: string } }

  'pomodoro:mini:show': { req: void; res: boolean }
  'pomodoro:mini:hide': { req: void; res: boolean }
  'pomodoro:mini:toggle': { req: void; res: boolean }
  'pomodoro:mini:isVisible': { req: void; res: boolean }

  'floatingNote:toggle': { req: void; res: boolean }
  'floatingNote:show': { req: void; res: boolean }
  'floatingNote:hide': { req: void; res: boolean }
  'floatingNote:isVisible': { req: void; res: boolean }

  'focus-shield:getConfig': {
    req: void
    res: {
      enabled: boolean
      apps: string[]
      websites: string[]
      mode: 'remind' | 'hide' | 'quit'
      supported: boolean
      websiteBlockSupported: boolean
    }
  }
  'focus-shield:setConfig': {
    req: {
      enabled?: boolean
      apps?: string[]
      websites?: string[]
      mode?: 'remind' | 'hide' | 'quit'
    }
    res: {
      enabled: boolean
      apps: string[]
      websites: string[]
      mode: 'remind' | 'hide' | 'quit'
      supported: boolean
    }
  }
  'focus-shield:setActive': { req: { active: boolean }; res: boolean }
  'focus-shield:temporaryAllow': { req: void; res: boolean }
  'focus-shield:currentState': {
    req: void
    res: {
      appName: string
      pattern: string
      kind: 'app' | 'website'
      url?: string | undefined
    } | null
  }
}
