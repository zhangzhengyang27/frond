/**
 * IPC 契约 · 公共类型与主进程类型再导出
 *
 * 2026-12-02 自 ipc-contract.ts 抽出（C3-6）：IpcContract 按家族拆到 ipc/*.ts 后，
 * 各分片与本文件共用这里的类型；外部仍从 @shared/ipc-contract 导入（那边 re-export）。
 *
 * ⚠ 只引「不带 electron/资源依赖」的模块：import type 同样会把被引模块编进
 * web 程序（typecheck:web），曾因此报 resources/icon.png?asset 找不到。
 */

/** 明暗选择（与 PreferencesDataStore.getTheme 的取值域一致） */
export type ThemeChoice = 'light' | 'dark' | 'auto'

export interface RecordingHistory {
  id: string
  filename: string
  filePath: string
  duration: number
  fileSize?: number | undefined
  thumbnail?: string | undefined
  createdAt: number
  recordingId?: string | undefined
}

/** 标记（原 MarkerService 返回形状内联；录屏功能已移除，保留契约类型供旧数据） */
export interface Marker {
  id: string
  label: string
  timestamp: number
  color?: string | undefined
  recordingId?: string | undefined
}

export type { PluginStateSnapshot } from '../plugin-protocol'
export type { FrontmostContext } from '../ai'
export type { EditorSettings, Preferences, UserThemeRejection } from '../wire/preferences'
export type { PopToRootMode } from '../popToRoot'
export type { Density } from '../density'
export type { CapsuleGlass } from '../capsuleGlass'
export type { TelemetryMode, CrashReportStatus } from '../types'
export type { ThemeDefinition } from '../themeSchema'
export type { UpdateStatus } from '../../renderer/src/types/update'
export type {
  PomodoroAddTaskOptions,
  PomodoroUpdateTaskPayload,
  PomodoroRecord,
  PomodoroSettings,
  PomodoroTask,
  DailyTrendPoint,
  ProjectDistributionPoint,
  HeatmapCell,
  TaskCompletionStats,
  ProjectTimerOverrides,
  PomodoroStatistics,
  PomodoroProject,
  PersistedTimerState,
  PomodoroDataStoreApi as PomodoroDataStore
} from '../wire/pomodoro'
export type {
  PomodoroNotificationMode,
  PomodoroShortcutAction,
  PomodoroShortcuts,
  PomodoroTraySnapshot
} from '../pomodoroIntegration'
export type { DevPluginInfo, InstalledPlugin, MarketItem } from '../wire/plugins'
export type { PermissionId, PermissionState, PermissionStatus } from '../wire/plugins'
export type { AutomationTaskView, DigestRunSummary } from '../automation'
export type { McpCallResult, McpServerView } from '../wire/mcp'
export type { McpToolCommand } from '../mcp'
export type { McpOverview, McpServerPublic } from '../wire/mcp'
export type { HyperKeyConfig } from '../wire/plugins'
export type { HotkeyConfig, HotkeyConflicts, CommandHotkeySpec } from '../wire/plugins'
export type { ExpansionConfig } from '../wire/plugins'
export type { PluginSearchItemStored } from '../wire/plugins'
export type { ActionResult, MainAction } from '../wire/plugins'
export type { SyncConfig } from '../wire/launcher'
export type {
  TagStoreApi as TagDataStore,
  ReminderServiceApi,
  ReminderFilter,
  NotesRepositoryApi,
  NoteFilter,
  SnippetFilter,
  SnippetStoreApi as SnippetDataStore,
  FolderStoreApi as FolderDataStore
} from '../wire/data'
export type { FrondSystemInfo } from '../wire/system'
export type { HardwareInfo } from '../wire/system'
export type { NotificationType, NotificationOptions } from '../wire/system'
export type { ClipboardHistoryItem } from '../wire/system'
export interface Clip {
  id: string
  videoId?: string | undefined
  startTime: number
  endTime: number
  label?: string | undefined
}
export interface ClipExportOptions {
  format: 'mp4' | 'webm' | 'gif'
  resolution: 720 | 1080 | 1440 | 2160
  fps: 30 | 60
  videoBitrateKbps?: number | undefined
  audioBitrateKbps?: number | undefined
  clips: Array<{ startTime: number; endTime: number; label?: string | undefined }>
  outputPath: string
  introPath?: string | undefined
  outroPath?: string | undefined
  backgroundMusic?: { path: string; volume?: number } | undefined
  transition?: 'fade' | 'cut' | 'slide' | undefined
  fadeDurationSec?: number | undefined
  gifPreset?: 'compact' | 'standard' | 'high' | undefined
}
export type { SnippetImportResult } from '../wire/system'
export type { Quicklink } from '../commands'
export type { AIConfig, AIChatMessage, AIChatSession, AIModelPreset } from '../ai'
export type {
  AIActionDef,
  AIActionPromptResult,
  AIContext,
  AIContextKind,
  AIRunActionRequest,
  AIRunActionResult
} from '../aiActions'
export type { ArchiveInfo } from '../wire/system'
export type { TrashItem } from '../wire/system'
export type { AppEntry } from '../wire/system'
export type { FileSearchOptions } from '../wire/system'
export type { BrowserTab } from '../wire/system'
export type { DictionaryDefinition } from '../wire/system'
export type { WindowInfo } from '../wire/system'
export type { ProcessInfo } from '../process'
export type { MenuBarItem } from '../menuBar'

/** 插件运行上下文（plugapi:getContext 的字段从这里派生，避免第二次定义形状） */
export interface PluginCtx {
  plugin: { id: string; name: string }
  cmd: string | null
  /** 命令参数值（多参数命令，胶囊参数表单收集后传入） */
  args: Record<string, string> | null
}
/** 质量预设的键（'low' | 'medium' | 'high'，取自 QUALITY_PRESETS 本身） */
/** 同步备份/恢复同形返回 */
export type SyncRunResult = { ok: boolean; count?: number; error?: string }
