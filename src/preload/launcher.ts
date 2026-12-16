import { ipcRenderer } from 'electron'
import type { IpcRequest } from '../shared/ipc-contract'
import type { FirstPartyPage } from '../shared/commands'
import type { McpToolArg } from '../shared/mcp'
import type { AIContext } from '../shared/aiActions'
import type { ContextCaptureConfig } from '../shared/contextCapture'
import type { CommandHotkeySpec, ExpansionConfig } from '../shared/wire/plugins'
import type { PluginStateSnapshot } from '../shared/plugin-protocol'
import { typedInvoke } from './typedIpc'

/**
 * 启动器胶囊窗 API。
 * 从 index.ts 拆出：原单文件经 prettier 格式化后会超过 1000 行体量棘轮上限。
 */
export const launcherApi = {
  toggle: () => ipcRenderer.send('launcher:toggle'),
  show: () => ipcRenderer.send('launcher:show'),
  hide: () => ipcRenderer.send('launcher:hide'),
  openModule: (moduleId: string, path: string) =>
    ipcRenderer.send('launcher:openModule', { moduleId, path }),
  /** 转发搜索框输入（插件 SubInputChange 钩子） */
  input: (value: string) => ipcRenderer.send('launcher:search-input', value),
  /** 搜索结果：运行插件命令（args = 命令参数值，多参数命令经胶囊表单收集） */
  openPlugin: (pluginId: string, cmd?: string, args?: Record<string, string>) =>
    ipcRenderer.send('launcher:openPlugin', { pluginId, cmd, args }),
  /** 关闭当前打开的插件（回到搜索列表） */
  closePlugin: () => ipcRenderer.send('launcher:closePlugin'),
  /** 退回插件自己压的那一层（P-2④ 第二半）；第一层不在这里退，那是 closePlugin */
  popPluginView: () => ipcRenderer.send('launcher:popPluginView'),
  /** 第一方内联页（Raycast 式）：外部入口唤起胶囊窗并打开对应页 */
  openFirstParty: (page: FirstPartyPage) => ipcRenderer.send('launcher:openFirstParty', { page }),
  /**
   * MCP 工具调用（P-4② 收尾）：⌘K 面板既没有参数格也没有结果页，
   * 把「跑这个工具」交给胶囊做——两个入口同一个行为，而不是面板里做半套。
   * 送的是**参数清单**（几个格、哪个必填）不是值：值由用户在胶囊里填。
   */
  runMcpTool: (payload: {
    serverId: string
    serverLabel: string
    tool: string
    argSpecs: McpToolArg[]
  }) => ipcRenderer.send('launcher:runMcpTool', payload),
  /** 胶囊侧订阅上述转交（主进程已把窗唤起） */
  onRunMcpTool: (
    cb: (payload: {
      serverId: string
      serverLabel: string
      tool: string
      argSpecs: McpToolArg[]
    }) => void
  ): (() => void) => {
    const l = (_e: unknown, payload: unknown): void => cb(payload as never)
    ipcRenderer.on('launcher:mcp:run', l as never)
    return () => ipcRenderer.removeListener('launcher:mcp:run', l as never)
  },
  /** B4 命令级深链：主进程已唤起胶囊，payload 里的 key 由渲染端在命令表里查 */
  onRunDeepLink: (
    cb: (payload: { key: string; args: Record<string, string> }) => void
  ): (() => void) => {
    const l = (_e: unknown, payload: unknown): void => cb(payload as never)
    ipcRenderer.on('launcher:run-deeplink', l as never)
    return () => ipcRenderer.removeListener('launcher:run-deeplink', l as never)
  },
  /** 第一方内联页打开事件（主进程转发，胶囊渲染端订阅） */
  onOpenFirstParty: (cb: (page: FirstPartyPage) => void): (() => void) => {
    const l = (_e: unknown, payload: { page: FirstPartyPage }): void => cb(payload.page)
    ipcRenderer.on('launcher:firstparty:open', l as never)
    return () => ipcRenderer.removeListener('launcher:firstparty:open', l as never)
  },
  /** B1 系统级划词：主进程捕获上下文（文本/文件/图片/URL）后交给胶囊 */
  onSelectionAI: (
    cb: (payload: { text?: string; context?: AIContext; note?: string }) => void
  ): (() => void) => {
    const l = (_e: unknown, payload: { text?: string; context?: AIContext; note?: string }): void =>
      cb(payload)
    ipcRenderer.on('launcher:selection-ai', l as never)
    return () => ipcRenderer.removeListener('launcher:selection-ai', l as never)
  },
  /** 独立模块窗已接管某路由（主窗口若正显示同路由应让位回 Hub） */
  onAppRouteTaken: (cb: (payload: { path: string }) => void): (() => void) => {
    const l = (_e: unknown, payload: { path: string }): void => cb(payload)
    ipcRenderer.on('app:route-taken', l as never)
    return () => ipcRenderer.removeListener('app:route-taken', l as never)
  },
  /** 已安装插件清单（搜索命令来源） */
  listPlugins: () => typedInvoke('launcher:listPlugins'),
  /** 性能基线（M0）：胶囊唤起耗时 */
  perf: () => typedInvoke('launcher:perf'),
  /** 保持打开（P-1.3）：返回主进程生效值 */
  setPinned: (pinned: boolean) => typedInvoke('launcher:setPinned', { pinned }),
  /** 紧凑模式（P-6⑤）：渲染端量好一条栏的高度报过来，主进程夹住后改窗 */
  setCompact: (compact: boolean, height: number) =>
    typedInvoke('launcher:setCompact', { compact, height }),
  /** Quicklinks（M2.3） */
  quicklinksList: () => typedInvoke('launcher:quicklinks:list'),
  quicklinksSave: (items: unknown[]) => typedInvoke('launcher:quicklinks:save', { items }),
  /** Quicklink favicon：返回本地缓存路径（image:// 加载），失败 null */
  quicklinkFavicon: (url: string) => typedInvoke('launcher:quicklink:favicon', { url }),
  linkPreview: (url: string) => typedInvoke('launcher:linkPreview', { url }),
  /** 插件偏好（M3.2，管理页读写） */
  getPreference: (pluginId: string, name: string) =>
    typedInvoke('launcher:getPreference', { pluginId, name }),
  setPreference: (pluginId: string, name: string, value: unknown) =>
    typedInvoke('launcher:setPreference', { pluginId, name, value }),
  /** 热键配置（M4：主热键可配置 + 命令级全局热键） */
  hotkeysGetConfig: () => typedInvoke('launcher:hotkeys:getConfig'),
  // 最近一轮注册的冲突清单（V4 P0-3：设置页冲突提示）
  hotkeysGetConflicts: () => typedInvoke('launcher:hotkeys:getConflicts'),
  hotkeysSetMain: (accelerator: string) => typedInvoke('launcher:hotkeys:setMain', { accelerator }),
  /** 截图热键（默认 ⌥⇧S）；传 '' 表示关闭 */
  hotkeysSetScreenshot: (accelerator: string) =>
    typedInvoke('launcher:hotkeys:setScreenshot', { accelerator }),
  /** 划词 Quick AI 热键（默认 ⌘⇧Space）；传 '' 表示关闭 */
  hotkeysSetSelectionAI: (accelerator: string) =>
    typedInvoke('launcher:hotkeys:setSelectionAI', { accelerator }),
  hotkeysSetCommand: (accelerator: string, spec: CommandHotkeySpec | null) =>
    typedInvoke('launcher:hotkeys:setCommand', { accelerator, spec }),
  /** WP2-02：系统级上下文捕获（敏感应用黑名单 / 总开关） */
  contextCaptureGetConfig: () => typedInvoke('launcher:contextCapture:getConfig'),
  contextCaptureSetConfig: (patch: Partial<ContextCaptureConfig>) =>
    typedInvoke('launcher:contextCapture:setConfig', patch),
  /** WP2-03：插件上下文动作（只返回已声明 ai.run 且启用的插件） */
  contextActionsList: () => typedInvoke('launcher:contextActions:list'),
  contextActionsAuthorize: (pluginId: string, actionId: string) =>
    typedInvoke('launcher:contextActions:authorize', { pluginId, actionId }),
  /** 两段式直达（主热键后按住修饰键再按字母） */
  hotkeysSetChord: (letter: string, spec: CommandHotkeySpec | null) =>
    typedInvoke('launcher:hotkeys:setChord', { letter, spec }),
  /** 片段文本扩展（M5.1）配置 / 权限诊断 */
  expansionGetConfig: () => typedInvoke('launcher:expansion:getConfig'),
  expansionSetConfig: (patch: Partial<ExpansionConfig>) =>
    typedInvoke('launcher:expansion:setConfig', { patch }),
  expansionProbe: () => typedInvoke('launcher:expansion:probe'),
  /** 从本地目录导入插件（管理页） */
  installFromFolder: (dirPath: string) => typedInvoke('launcher:installFromFolder', { dirPath }),
  /** 插件市场：打包索引 + 可选远程索引（P-3.1） */
  marketList: () => typedInvoke('launcher:market:list'),
  marketIndexInfo: () => typedInvoke('launcher:market:indexInfo'),
  marketSetIndexUrl: (url: string) => typedInvoke('launcher:market:setIndexUrl', { url }),
  marketRefreshIndex: () => typedInvoke('launcher:market:refreshIndex'),
  marketInstall: (entryId: string) => typedInvoke('launcher:market:install', { entryId }),
  /** 市场版本更新：覆盖安装最新版 */
  marketUpdate: (entryId: string) => typedInvoke('launcher:market:update', { entryId }),
  /** P-3.2：已装插件可更新清单（id → 新版本，来源见 market:list） */
  pluginUpdatesList: () => typedInvoke('launcher:pluginUpdates:list'),
  /** 插件开发模式（本地目录 link + 文件 watcher 热重载） */
  devPluginsList: () => typedInvoke('launcher:devPlugins:list'),
  devPluginsAdd: (dirPath: string) => typedInvoke('launcher:devPlugins:add', { dirPath }),
  devPluginsRemove: (pluginId: string) => typedInvoke('launcher:devPlugins:remove', { pluginId }),
  devPluginsSetAutoReload: (pluginId: string, autoReload: boolean) =>
    typedInvoke('launcher:devPlugins:setAutoReload', { pluginId, autoReload }),
  devPluginsReload: (pluginId: string) => typedInvoke('launcher:devPlugins:reload', { pluginId }),
  onDevPluginsChanged: (
    cb: (payload: {
      kind: 'added' | 'removed' | 'reloaded' | 'error'
      pluginId: string
      name?: string
      error?: string
    }) => void
  ): (() => void) => {
    const l = (_e: unknown, payload: unknown): void => cb(payload as Parameters<typeof cb>[0])
    ipcRenderer.on('launcher:devPlugins:changed', l)
    return () => ipcRenderer.removeListener('launcher:devPlugins:changed', l)
  },
  removePlugin: (pluginId: string) => typedInvoke('launcher:removePlugin', { pluginId }),
  pluginDevtools: (pluginId: string) => typedInvoke('launcher:pluginDevtools', { pluginId }),
  setPluginEnabled: (pluginId: string, enabled: boolean) =>
    typedInvoke('launcher:setPluginEnabled', { pluginId, enabled }),
  selectPluginFolder: () => typedInvoke('launcher:selectPluginFolder'),
  openPluginsDir: () => ipcRenderer.send('launcher:openPluginsDir'),
  syncGetConfig: () => typedInvoke('launcher:syncGetConfig'),
  syncSetConfig: (config: IpcRequest<'launcher:syncSetConfig'>['config']) =>
    typedInvoke('launcher:syncSetConfig', { config }),
  syncTest: (configOverride: IpcRequest<'launcher:syncTest'>['configOverride']) =>
    typedInvoke('launcher:syncTest', { configOverride }),
  syncBackup: () => typedInvoke('launcher:syncBackup'),
  syncRestore: () => typedInvoke('launcher:syncRestore'),
  onShown: (cb: () => void): (() => void) => {
    const l = (): void => cb()
    ipcRenderer.on('launcher:shown', l)
    return () => ipcRenderer.removeListener('launcher:shown', l)
  },
  /** 当前插件状态（挂载后主动拉取，兜住丢失的一次性推送） */
  getPluginState: () => typedInvoke('launcher:getPluginState'),
  /** 插件状态变化（打开/关闭/副输入框 placeholder/声明式列表） */
  onPluginChanged: (cb: (state: PluginStateSnapshot) => void): (() => void) => {
    const l = (_e: unknown, state: unknown): void => cb(state as PluginStateSnapshot)
    ipcRenderer.on('launcher:plugin-changed', l as never)
    return () => ipcRenderer.removeListener('launcher:plugin-changed', l as never)
  },
  /** 插件 showHud 轻提示（spec 3.3）：瞬时事件不进快照，独立通道 */
  onPluginHud: (cb: (payload: { title: string; pluginName: string }) => void): (() => void) => {
    const l = (_e: unknown, payload: unknown): void =>
      cb(payload as { title: string; pluginName: string })
    ipcRenderer.on('launcher:plugin-hud', l as never)
    return () => ipcRenderer.removeListener('launcher:plugin-hud', l as never)
  },
  // #11 M2：React 表单视图提交（表单到达经 plugin-changed 快照，不再单开通道）
  pluginFormSubmit: (values: Record<string, string | boolean>) =>
    typedInvoke('launcher:plugin-form-submit', { values }),
  // #5 插件双通道：searchable 插件持久化条目的合并读取与更新推送
  pluginSearchList: () => typedInvoke('launcher:pluginSearchItems:list'),
  onPluginSearchIndexUpdated: (cb: () => void): (() => void) => {
    const l = (): void => cb()
    ipcRenderer.on('launcher:plugin-search-index-updated', l as never)
    return () => ipcRenderer.removeListener('launcher:plugin-search-index-updated', l as never)
  },
  /**
   * 命令表变了（插件装/卸/启停/市场更新，或 MCP 工具清单变化）。
   * 回调带上**是哪一路**：渲染端只重拉那一路，别连带把别的源也刷一遍（会把选中位反复归零）。
   */
  onCommandTableChanged: (cb: (source: 'plugins' | 'mcp') => void): (() => void) => {
    const l = (_e: unknown, payload: { source?: 'plugins' | 'mcp' }): void =>
      cb(payload?.source ?? 'plugins')
    ipcRenderer.on('launcher:command-table-changed', l as never)
    return () => ipcRenderer.removeListener('launcher:command-table-changed', l as never)
  },
  /** 执行声明式条目的 callback 动作（copy/open 由胶囊本地执行） */
  runPluginAction: (pluginId: string, itemIndex: number, actionIndex: number) =>
    typedInvoke('launcher:plugin-run-action', { pluginId, itemIndex, actionIndex })
}
