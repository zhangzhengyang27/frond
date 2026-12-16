/**
 * IPC 契约 · 偏好 / 主题 / 日志 / 更新 / 崩溃（2026-12-02 自 ipc-contract.ts 拆出，C3-6）
 */
import type {
  CapsuleGlass,
  CrashReportStatus,
  Density,
  EditorSettings,
  PopToRootMode,
  Preferences,
  TelemetryMode,
  ThemeChoice,
  ThemeDefinition,
  UpdateStatus,
  UserThemeRejection
} from './contract-types'

export interface CoreIpc {
  // ─────────── 偏好（preferences:*，2026-09-19 起统一单对象入参）───────────
  // 约定：每个通道一个 req 对象；无入参写 void。preload 对渲染端仍暴露原 JS 签名
  // （如 setTheme('dark')），折算发生在那一层，所以渲染端与插件面不受影响。
  'preferences:getTheme': { req: void; res: ThemeChoice }
  'preferences:setTheme': { req: { theme: ThemeChoice }; res: void }
  'preferences:getPreferences': { req: void; res: Preferences }
  'preferences:getEditorSettings': { req: void; res: EditorSettings }
  'preferences:updateEditorSettings': {
    req: Partial<EditorSettings>
    res: EditorSettings
  }
  'preferences:isOnboardingCompleted': { req: void; res: boolean }
  'preferences:setOnboardingCompleted': { req: void; res: void }
  'preferences:resetOnboarding': { req: void; res: void }
  'preferences:getFavoriteModules': { req: void; res: string[] }
  'preferences:setFavoriteModules': { req: { ids: string[] }; res: void }
  'preferences:getFallbackDisabled': { req: void; res: string[] }
  'preferences:setFallbackDisabled': { req: { ids: string[] }; res: void }
  'preferences:getFallbackOrder': { req: void; res: string[] }
  'preferences:setFallbackOrder': { req: { ids: string[] }; res: void }
  'preferences:getPopToRootMode': { req: void; res: PopToRootMode }
  'preferences:setPopToRootMode': { req: { mode: PopToRootMode }; res: void }
  'preferences:getWindowGap': { req: void; res: number }
  'preferences:setWindowGap': { req: { px: number }; res: void }
  /** 列表密度档（P-6 Compact Mode）：主进程只认两个值，非法回落 comfortable */
  'preferences:getDensity': { req: void; res: Density }
  'preferences:setDensity': { req: { density: string }; res: Density }
  /** 胶囊玻璃档（P-6）：opaque 是默认，等于不覆盖任何 token */
  'preferences:getCapsuleGlass': { req: void; res: CapsuleGlass }
  'preferences:setCapsuleGlass': { req: { glass: string }; res: CapsuleGlass }
  'capsule-glass:changed': { req: CapsuleGlass; res: void }
  /** 主进程 → 各窗口：密度档变了（与 theme:changed 同形） */
  'density:changed': { req: Density; res: void }
  /** 紧凑模式（P-6⑤）：空查询时把胶囊收成一条栏，默认关 */
  'preferences:getCompactMode': { req: void; res: boolean }
  'preferences:setCompactMode': { req: { enabled: boolean }; res: boolean }
  'compact-mode:changed': { req: boolean; res: void }
  /** 渲染端 → 主进程：当前该不该收成一条栏（高度由渲染端量来，主进程夹一次） */
  'launcher:setCompact': { req: { compact: boolean; height: number }; res: void }
  'preferences:getAutoJoinEnabled': { req: void; res: boolean }
  'preferences:setAutoJoinEnabled': { req: { enabled: boolean }; res: void }

  // ─────────── 用户主题文件（#12 Phase 2）───────────
  'userTheme:list': {
    req: void
    res: {
      active: string
      themes: ThemeDefinition[]
      rejected: UserThemeRejection[]
      dir: string
    }
  }
  'userTheme:setActive': {
    req: { id: string }
    res: { ok: boolean; active?: string; error?: string }
  }
  'userTheme:install': {
    req: void
    res: { ok: boolean; theme?: ThemeDefinition; canceled?: boolean; error?: string }
  }
  'userTheme:openDir': { req: void; res: { ok: boolean } }

  // Prettier 格式化（req 原本就是 {text, parser} 对象，符合约定）
  'prettier:format': { req: { text: string; parser: string }; res: string }

  // ─────────── 日志（真实通道是 log:export，返回落地路径或 null）───────────
  'log:export': {
    req: void
    res: string | null
  }

  // ─────────── 自动更新（真实通道 update:*，不是 updater.*）───────────
  'update:check': { req: void; res: UpdateStatus }
  'update:download': { req: void; res: void }
  'update:install': { req: void; res: void }

  // ─────────── 日志与遥测（log:*）───────────
  'log:getMode': { req: void; res: TelemetryMode }
  'log:setMode': { req: { mode: TelemetryMode }; res: TelemetryMode }
  /** B52①：渲染端日志进主进程环形缓冲（console 桥走这条，fire-and-forget 语义） */
  'log:add': {
    req: {
      level: 'debug' | 'info' | 'warn' | 'error'
      scope: string
      message: string
      error?: { message: string; stack?: string } | undefined
    }
    res: { ok: boolean }
  }

  // ─────────── 崩溃上报（crash:*，opt-in：仅本地收集转储，无服务器自动上传）───────────
  'crash:getStatus': { req: void; res: CrashReportStatus }
  'crash:setOptIn': { req: { enabled: boolean }; res: CrashReportStatus }
  /** 诊断摘要进剪贴板（不进 URL）+ 打开 GitHub Issue 模板 */
  'crash:openIssueTemplate': { req: void; res: { ok: boolean; error?: string } }

  // ─────────── 自动更新其余通道（update:*）───────────
  'update:getStatus': { req: void; res: UpdateStatus }
  'update:getCurrentVersion': { req: void; res: string }
}
