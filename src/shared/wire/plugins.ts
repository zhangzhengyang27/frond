/**
 * IPC 线格式：插件 / 市场 / 热键 / 权限（N6 第一阶段，2026-12-03）
 *
 * 这些形状以前是从 `src/main/**` 的实现类型 `export type` 过来的——共享层反向依赖
 * 主进程，`typecheck:web` 因此被拖去编译上百个 main 文件（见 `sharedLayering.test.ts`）。
 * 现在定义在这里，**main 反过来 import**，依赖方向回到 `main → shared`。
 *
 * 约束：本目录不得 import 任何 `src/main/**`；只放可跨 IPC 的结构化数据（无函数、无 Electron 句柄）。
 */
import type {
  PluginApiMode,
  PluginArgument,
  PluginCommandMode,
  PluginPreferenceDeclaration,
  PluginSearchItem
} from '../plugin-protocol'

export interface PluginCommand {
  code: string
  title: string
  description?: string
  mode?: PluginCommandMode
  arguments?: PluginArgument[]
}

export interface PluginManifest {
  id: string
  name: string
  version?: string | undefined
  description?: string
  main?: string
  icon?: string
  devServer?: string
  commands?: PluginCommand[]
  preferences?: PluginPreferenceDeclaration[]
  searchable?: boolean
  api?: PluginApiMode
  permissions?: string[]
  /** WP2-03：声明式上下文动作（需 permissions 含 ai.run 才会出现在动作面板） */
  contextActions?: import('../plugin-protocol').PluginContextAction[]
}

export type PluginOriginKind = 'builtin' | 'market' | 'local' | 'dev'
export interface PluginOrigin {
  kind: PluginOriginKind
  ref?: string
}

export interface InstalledPlugin extends PluginManifest {
  enabled: boolean
  sourcePath?: string
  installedAt: number
  updatedAt?: number
  origin?: PluginOrigin
}

export interface MarketEntry {
  id: string
  name: string
  version?: string | undefined
  description?: string | undefined
  author?: string | undefined
  download: string
  sha256?: string | undefined
  category?: string | undefined
}

export interface MarketItem extends MarketEntry {
  source: 'bundled' | 'curated' | 'remote'
  installed: boolean
  installedVersion?: string | undefined
  updatable: boolean
}

export interface DevPluginEntry {
  pluginId: string
  sourceDir: string
  autoReload: boolean
}

export interface DevPluginInfo extends DevPluginEntry {
  name?: string | undefined
  version?: string | undefined
  installed: boolean
  sourceExists: boolean
  manifestValid: boolean
}

export interface CommandHotkeySpec {
  kind: 'module' | 'system' | 'quicklink' | 'firstParty'
  id?: string | undefined
  path?: string | undefined
  url?: string | undefined
}

export interface HotkeyConfig {
  main: string
  screenshot: string
  selectionAI: string
  commands: Record<string, CommandHotkeySpec>
  chords: Record<string, CommandHotkeySpec>
}

export interface HotkeyConflicts {
  main: boolean
  screenshot: boolean
  selectionAI: boolean
  commands: string[]
}

export type QuickPressAction = 'toggle' | 'escape' | 'caps' | 'nothing'

export interface HyperKeyConfig {
  enabled: boolean
  quickPress: QuickPressAction
}

export interface ExpansionConfig {
  enabled: boolean
  soundOn: boolean
}

export type PluginSearchItemStored = PluginSearchItem & { pluginId: string }

export type PermissionId = 'accessibility' | 'calendar' | 'screenRecording'
export type PermissionState =
  'granted' | 'denied' | 'not-determined' | 'restricted' | 'unknown' | 'unsupported'

export interface PermissionStatus {
  id: PermissionId
  label: string
  usedBy: string
  state: PermissionState
  canRequest: boolean
  note?: string | undefined
}

/** `action:invoke` 的线格式（主进程仍会逐字段重新校验） */
export type MainAction =
  | { type: 'system'; cmdId: string }
  | { type: 'app'; path: string }
  | { type: 'quicklink'; url: string }
  | { type: 'file'; path: string }
  | { type: 'clipboardItem'; id: string }
  | { type: 'snippetItem'; id: string }
  | { type: 'copyText'; text: string }
  | { type: 'openUrl'; url: string }

export interface ActionResult {
  ok: boolean
  error?: string | undefined
}
