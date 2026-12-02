/**
 * IPC 契约 · 公共类型与主进程类型再导出
 *
 * 2026-12-02 自 ipc-contract.ts 抽出（C3-6）：IpcContract 按家族拆到 ipc/*.ts 后，
 * 各分片与本文件共用这里的类型；外部仍从 @shared/ipc-contract 导入（那边 re-export）。
 *
 * ⚠ 只引「不带 electron/资源依赖」的模块：import type 同样会把被引模块编进
 * web 程序（typecheck:web），曾因此报 resources/icon.png?asset 找不到。
 */

import type { getContextBySender } from '../../main/launcher/runtime'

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
export type { EditorSettings, Preferences } from '../../main/stores/PreferencesDataStore'
export type { PopToRootMode } from '../popToRoot'
export type { Density } from '../density'
export type { CapsuleGlass } from '../capsuleGlass'
export type { TelemetryMode, CrashReportStatus } from '../types'
export type { ThemeDefinition } from '../themeSchema'
export type { UserThemeRejection } from '../../main/modules/userThemes'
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
  PomodoroDataStore
} from '../../main/stores/PomodoroDataStore'
export type { PomodoroStatistics } from '../../main/db/repos/PomodoroRepository'
export type { PomodoroProject } from '../../main/db/repos/ProjectRepository'
export type { PersistedTimerState } from '../../main/db/repos/PomodoroTimerStateRepository'
export type {
  PomodoroNotificationMode,
  PomodoroShortcutAction,
  PomodoroShortcuts,
  PomodoroTraySnapshot
} from '../pomodoroIntegration'
export type { InstalledPlugin } from '../../main/launcher/pluginStore'
export type { PermissionId, PermissionState, PermissionStatus } from '../../main/ipc/permissions'
export type { AutomationTaskView } from '../automation'
export type { McpCallResult, McpServerView } from '../../main/services/mcp/client'
export type { McpToolCommand } from '../mcp'
export type { McpOverview, McpServerPublic } from '../../main/services/mcp/store'
export type {
  MarketItem,
  installFromMarket,
  marketIndexInfo,
  refreshRemoteIndex,
  computePluginUpdates
} from '../../main/launcher/market'
export type {
  DevPluginInfo,
  addDevPlugin,
  setDevAutoReload,
  reloadDevPlugin
} from '../../main/launcher/devPlugins'
export type { HyperKeyConfig } from '../../main/modules/hyperKey'
export type { HotkeyConfig, HotkeyConflicts, CommandHotkeySpec } from '../../main/launcher/hotkeys'
export type { ExpansionConfig } from '../../main/modules/textExpansion'
export type { probeGlobalKeys } from '../../main/modules/globalKeys'
export type { PluginSearchItemStored } from '../../main/launcher/pluginSearchIndex'
export type { dispatchMainAction, MainAction } from '../../main/launcher/actionHandlers'
export type {
  getPluginPreference,
  listPluginPreferences,
  setPluginPreference,
  setDeclaredList,
  clearDeclaredList,
  setDeclaredView,
  submitPluginFormValues,
  runPluginCallback,
  proxyPluginFetch,
  getContextBySender
} from '../../main/launcher/runtime'
export type { fileIndex } from '../../main/modules/fileIndex/service'
export type {
  listScriptCommands,
  runScriptCommand
} from '../../main/modules/scriptCommands'
export type { SyncConfig, testConnection } from '../../main/launcher/sync'
export type { TagDataStore } from '../../main/stores/TagDataStore'
export type { reminderService } from '../../main/services/ReminderService'
export type { ReminderFilter } from '../../main/db/repos/ReminderRepository'
export type { notesRepository, NoteFilter } from '../../main/db/repos/NotesRepository'
export type { SnippetFilter } from '../../main/db/repos/SnippetRepository'
export type { SnippetDataStore } from '../../main/stores/SnippetDataStore'
export type { FolderDataStore } from '../../main/stores/FolderDataStore'
export type { SystemInfo as FrondSystemInfo } from '../../main/ipc/system'
export type { SystemInfo as HardwareInfo } from '../../main/services/SystemInfoService'
export type { NotificationType, NotificationOptions } from '../../main/services/NotificationService'
export type {
  clipboardHistory,
  ClipboardHistoryItem
} from '../../main/services/ClipboardHistoryService'
export type { focusShield } from '../../main/modules/focusShield'
export type { screenshotIndexService } from '../../main/services/ScreenshotIndexService'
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
export type { SnippetImportResult } from '../../main/services/SnippetTransferService'
export type { Quicklink } from '../commands'
export type { AIConfig, AIChatMessage, AIChatSession, AIModelPreset } from '../ai'
export type { ArchiveInfo } from '../../main/db/legacyArchive'
export type { listCloudBackups, backupFullDb, restoreFullDb } from '../../main/launcher/cloudBackup'
export type { dataSyncStatus, pushDataSync, pullDataSync } from '../../main/launcher/dataSync'
export type { calendarService } from '../../main/services/CalendarService'
export type { TrashItem } from '../../main/services/TrashService'
export type {
  getAliases,
  getAliasesForCommand,
  setAlias,
  removeAlias
} from '../../main/services/AliasService'
export type { AppEntry } from '../../main/ipc/applications'
export type { FileSearchOptions } from '../../main/modules/fileSearch'
export type { BrowserTab } from '../../main/services/BrowserTabsService'
export type { DictionaryDefinition } from '../../main/services/DictionaryService'
export type { WindowInfo } from '../../main/services/WindowSwitcherService'
export type { ProcessInfo } from '../process'
export type { MenuBarItem } from '../menuBar'

/** 插件运行上下文（plugapi:getContext 的字段从这里派生，避免第二次定义形状） */
export type PluginCtx = NonNullable<ReturnType<typeof getContextBySender>>
/** 质量预设的键（'low' | 'medium' | 'high'，取自 QUALITY_PRESETS 本身） */
/** 同步备份/恢复同形返回 */
export type SyncRunResult = { ok: boolean; count?: number; error?: string }
