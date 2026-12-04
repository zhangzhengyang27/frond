/**
 * IPC 线格式：系统 / 通知 / 剪贴板 / 应用与文件（N6 第一阶段，2026-12-03）
 *
 * 依赖方向：main → shared。本文件不 import 任何 `src/main/**`。
 */

export enum NotificationType {
  INFO = 'info',
  SUCCESS = 'success',
  WARNING = 'warning',
  ERROR = 'error',
  POMODORO = 'pomodoro',
  RECORDING = 'recording'
}

export interface NotificationOptions {
  icon?: string
  sound?: boolean
  timeout?: number
  actions?: Array<{ text: string; action: string }>
  /** @deprecated 函数无法跨 IPC 传输；改用 notification:event */
  onClick?: never
  /** @deprecated 同上 */
  onClose?: never
}

/** 「存储 / 迁移」页读的本机信息（原 main/ipc/system.ts） */
export interface FrondSystemInfo {
  userDataPath: string
  dbPath: string
  legacyArchivePath: string | null
  migrationDone: boolean
}

/** 「系统信息」面板读的硬件/资源读数（原 main/services/SystemInfoService.ts） */
export interface HardwareInfo {
  osVersion: string
  chip: string
  cpuCores: number
  cpuUsage: number
  memoryTotal: number
  memoryUsed: number
  memoryUsage: number
  diskTotal: number
  diskUsed: number
  diskUsage: number
  uptimeHours: number
  hostname: string
}

export type ClipboardItemKind = 'text' | 'image' | 'files' | 'link'

export interface ClipboardHistoryItem {
  id: string
  kind: ClipboardItemKind
  text?: string
  paths?: string[]
  filePath?: string
  width?: number
  height?: number
  pinned?: boolean
  createdAt: number
  sourceApp?: string | undefined
  keywords?: string[]
  ocrText?: string | undefined
  ocrStatus?: 'pending' | 'done' | 'failed' | undefined
  html?: string | undefined
  rtf?: string | undefined
}

export interface TrashItem {
  name: string
  path: string
  size: number
  deletedAt?: number
  type: 'file' | 'folder'
}

export interface BrowserTab {
  id: string
  browser: 'chrome' | 'safari'
  title: string
  url: string
  windowId: number
  tabIndex: number
}

export interface DictionaryDefinition {
  word: string
  phonetic?: string
  meanings: Array<{
    partOfSpeech: string
    definitions: Array<{ definition: string; example?: string }>
  }>
}

export interface WindowInfo {
  id: string
  appName: string
  title: string
  pid: number
  occurrence?: number
  icon?: string
}

export interface AppEntry {
  name: string
  path: string
  icon?: string
  aliases?: string[]
}

export interface FileSearchOptions {
  mode?: 'name' | 'content'
  onlyIn?: string | undefined
  /**
   * 只查文件索引，Windows 上不起 PowerShell 递归兜底。
   * 启动器每次击键都用它：兜底一次要几百毫秒到数秒，会把键入 p95 拖出预算；
   * 索引没命中时宁可少几行文件，也不让整个结果面板等 PowerShell。
   */
  indexOnly?: boolean
}

export interface ArchiveInfo {
  path: string
  ts: string
  files: Array<{ name: string; size: number }>
  totalSize: number
}

export interface SnippetImportResult {
  imported: number
  skipped: number
  total: number
}
