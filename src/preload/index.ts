import { contextBridge, ipcRenderer } from 'electron'
import type { TelemetryMode, ShotOkRes, ShotWindowCaptureRes, ShotWindowListRes } from './index.d'
import type { UpdateEvent } from '../renderer/src/types/update'
import type { PopToRootMode } from '../shared/popToRoot'
import type { ScreenshotWindowInfo } from '../shared/wire/screenshot'
import type { Density } from '../shared/density'
import type { CapsuleGlass } from '../shared/capsuleGlass'
import { typedInvoke } from './typedIpc'
import type { IpcRequest } from '../shared/ipc-contract'
import { createAiApi } from './ai'
import { pomodoroApi } from './pomodoro'
import { launcherApi } from './launcher'
// Re-export types for renderer process
export type {
  Application,
  Snippet,
  SnippetContent,
  Tag,
  EditorSettings,
  Preferences,
  Folder,
  TelemetryMode
} from './index.d'
// Custom APIs for renderer（类型契约 = 本对象自身的推导类型，index.d.ts 的 Window.api 引用它）
const api = {
  // 应用搜索相关 API
  getApplications: () => typedInvoke('get-applications'),
  refreshApplications: () => typedInvoke('refresh-applications'),
  /** 应用包元数据（胶囊详情面板异步取，只在选中应用行时调用） */
  readAppInfo: (appPath: string) => typedInvoke('applications:readInfo', { appPath }),
  launchApplication: (appPath: string) => typedInvoke('launch-application', { appPath }),
  /** 本 webContents 是否为主窗口（App 级单例只在主窗口初始化） */
  isPrimaryWindow: () => typedInvoke('app:isPrimaryWindow'),
  hideMainWindow: () => typedInvoke('app:hideMainWindow'),
  // ⌘R 刷新应用列表（主进程 watcher 拦截按键后转发；返回取消订阅函数）
  onRefreshApplications: (cb: () => void): (() => void) => {
    const l = (): void => cb()
    ipcRenderer.on('app:refresh-applications', l)
    return () => ipcRenderer.removeListener('app:refresh-applications', l)
  },
  // 番茄钟相关 API（实现在 ./pomodoro.ts）
  pomodoro: pomodoroApi,
  // 代码片段相关 API
  snippet: {
    quickSearch: (query: string, limit: number) =>
      typedInvoke('snippet:quickSearch', { query, limit }),
    getSnippets: (filters?: IpcRequest<'snippet:getSnippets'>['filters']) =>
      typedInvoke('snippet:getSnippets', { filters }),
    listSnippets: (
      filters: IpcRequest<'snippet:listSnippets'>['filters'],
      limit: IpcRequest<'snippet:listSnippets'>['limit'],
      offset: IpcRequest<'snippet:listSnippets'>['offset']
    ) => typedInvoke('snippet:listSnippets', { filters, limit, offset }),
    getSnippetById: (id: string) => typedInvoke('snippet:getSnippetById', { id }),
    addSnippet: (snippet: IpcRequest<'snippet:addSnippet'>) =>
      typedInvoke('snippet:addSnippet', snippet),
    updateSnippet: (id: string, updates: IpcRequest<'snippet:updateSnippet'>['updates']) =>
      typedInvoke('snippet:updateSnippet', { id, updates }),
    deleteSnippet: (id: string) => typedInvoke('snippet:deleteSnippet', { id }),
    permanentlyDeleteSnippet: (id: string) =>
      typedInvoke('snippet:permanentlyDeleteSnippet', { id }),
    restoreSnippet: (id: string) => typedInvoke('snippet:restoreSnippet', { id }),
    duplicateSnippet: (id: string) => typedInvoke('snippet:duplicateSnippet', { id }),
    getStatistics: () => typedInvoke('snippet:getStatistics'),
    emptyTrash: () => typedInvoke('snippet:emptyTrash'),
    /** B3：导出全部片段为 JSON 文件（弹出保存对话框） */
    exportAll: () => typedInvoke('snippet:exportAll'),
    /** B3：从 JSON 文件导入片段（弹出选择对话框，同 id 去重合并） */
    importFile: () => typedInvoke('snippet:importFile'),
    /** P-3：从 Espanso match YAML 导入（选文件 → 解析映射 → 去触发词冲突落库） */
    importEspanso: () => typedInvoke('snippet:importEspanso'),
    /** B58：查询与该触发词冲突的其它片段（编辑器实时提示用） */
    findTriggerConflict: (trigger: string, excludeId: string) =>
      typedInvoke('snippet:findTriggerConflict', { trigger, excludeId }),
    /** B58 批C：胶囊轻路径索引（不解密 contents） */
    getIndex: () => typedInvoke('snippet:getIndex'),
    /** B58 批C：复制指定块并粘贴到前台应用（⇧↵；无授权退化为仅复制） */
    pasteToForeground: (id: string, blockIndex?: number) =>
      typedInvoke('snippet:pasteToForeground', {
        id,
        ...(blockIndex != null ? { blockIndex } : {})
      })
  },
  // 标签相关 API
  tag: {
    getTags: () => typedInvoke('tag:getTags'),
    getTagById: (id: string) => typedInvoke('tag:getTagById', { id }),
    addTag: (name: string, opts?: IpcRequest<'tag:addTag'>['opts']) =>
      typedInvoke('tag:addTag', { name, opts }),
    updateTag: (id: string, updates: IpcRequest<'tag:updateTag'>['updates']) =>
      typedInvoke('tag:updateTag', { id, updates }),
    deleteTag: (id: string) => typedInvoke('tag:deleteTag', { id }),
    getTagsByIds: (ids: string[]) => typedInvoke('tag:getTagsByIds', { ids })
  },
  // Prettier 格式化 API
  prettier: {
    format: (text: string, parser: string) => typedInvoke('prettier:format', { text, parser })
  },
  // 用户主题文件（#12 Phase 2：userData/themes/*.json）
  userTheme: {
    list: () => typedInvoke('userTheme:list'),
    setActive: (id: string) => typedInvoke('userTheme:setActive', { id }),
    install: () => typedInvoke('userTheme:install'),
    openDir: () => typedInvoke('userTheme:openDir'),
    onChanged: (cb: (activeId: string) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, id: string): void => cb(id)
      ipcRenderer.on('userTheme:changed', listener)
      return () => ipcRenderer.removeListener('userTheme:changed', listener)
    }
  },
  // 偏好设置 API
  preferences: {
    getEditorSettings: () => typedInvoke('preferences:getEditorSettings'),
    updateEditorSettings: (updates: IpcRequest<'preferences:updateEditorSettings'>) =>
      typedInvoke('preferences:updateEditorSettings', updates),
    getTheme: () => typedInvoke('preferences:getTheme'),
    setTheme: (theme: 'light' | 'dark' | 'auto') => typedInvoke('preferences:setTheme', { theme }),
    // B4 修复：订阅主进程的主题广播（多窗口主题同步）
    onThemeChanged: (cb: (theme: 'light' | 'dark' | 'auto') => void) => {
      const listener = (_e: Electron.IpcRendererEvent, t: 'light' | 'dark' | 'auto'): void => cb(t)
      ipcRenderer.on('theme:changed', listener)
      return () => ipcRenderer.removeListener('theme:changed', listener)
    },
    getPreferences: () => typedInvoke('preferences:getPreferences'),
    // onboarding 状态（首次启动引导）
    isOnboardingCompleted: () => typedInvoke('preferences:isOnboardingCompleted'),
    setOnboardingCompleted: () => typedInvoke('preferences:setOnboardingCompleted'),
    resetOnboarding: () => typedInvoke('preferences:resetOnboarding'),
    // 用户选的常用模块（onboarding 步骤 3 写入）
    getFavoriteModules: () => typedInvoke('preferences:getFavoriteModules'),
    setFavoriteModules: (ids: string[]) => typedInvoke('preferences:setFavoriteModules', { ids }),
    // 兜底命令启停（V4 P0-3）
    getFallbackDisabled: () => typedInvoke('preferences:getFallbackDisabled'),
    setFallbackDisabled: (ids: string[]) => typedInvoke('preferences:setFallbackDisabled', { ids }),
    // 兜底命令自定义顺序（V4 P0-3）
    getFallbackOrder: () => typedInvoke('preferences:getFallbackOrder'),
    setFallbackOrder: (ids: string[]) => typedInvoke('preferences:setFallbackOrder', { ids }),
    // Pop to Root 三态（V4 P0-3）
    getPopToRootMode: () => typedInvoke('preferences:getPopToRootMode'),
    setPopToRootMode: (mode: PopToRootMode) =>
      typedInvoke('preferences:setPopToRootMode', { mode }),
    getWindowGap: () => typedInvoke('preferences:getWindowGap'),
    setWindowGap: (px: number) => typedInvoke('preferences:setWindowGap', { px }),
    getAutoJoinEnabled: () => typedInvoke('preferences:getAutoJoinEnabled'),
    setAutoJoinEnabled: (enabled: boolean) =>
      typedInvoke('preferences:setAutoJoinEnabled', { enabled }),
    // 密度档 / 玻璃档 / 紧凑模式（P-6）：都是「一处改完别的窗口要立刻跟上」的档，
    // 所以每档三件套 get + set + on…Changed（订阅函数返回取消订阅，与 onThemeChanged 同形）
    getDensity: () => typedInvoke('preferences:getDensity'),
    setDensity: (density: string) => typedInvoke('preferences:setDensity', { density }),
    onDensityChanged: (cb: (density: Density) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, d: Density): void => cb(d)
      ipcRenderer.on('density:changed', listener)
      return () => ipcRenderer.removeListener('density:changed', listener)
    },
    getCapsuleGlass: () => typedInvoke('preferences:getCapsuleGlass'),
    setCapsuleGlass: (glass: string) => typedInvoke('preferences:setCapsuleGlass', { glass }),
    onCapsuleGlassChanged: (cb: (glass: CapsuleGlass) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, g: CapsuleGlass): void => cb(g)
      ipcRenderer.on('capsule-glass:changed', listener)
      return () => ipcRenderer.removeListener('capsule-glass:changed', listener)
    },
    getCompactMode: () => typedInvoke('preferences:getCompactMode'),
    setCompactMode: (enabled: boolean) => typedInvoke('preferences:setCompactMode', { enabled }),
    onCompactModeChanged: (cb: (enabled: boolean) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, on: boolean): void => cb(on)
      ipcRenderer.on('compact-mode:changed', listener)
      return () => ipcRenderer.removeListener('compact-mode:changed', listener)
    }
  },
  /**
   * 崩溃上报（crash:*，opt-in）：转储只在本机，无服务器自动上传。
   * 诊断摘要在主进程生成并进剪贴板，这里只暴露开关与打开 Issue 模板。
   */
  crash: {
    getStatus: () => typedInvoke('crash:getStatus'),
    setOptIn: (enabled: boolean) => typedInvoke('crash:setOptIn', { enabled }),
    openIssueTemplate: () => typedInvoke('crash:openIssueTemplate')
  },
  /**
   * 截图。覆盖层协议（`SCREENSHOT:*` 那一组）随树内自研编辑器一起删了 ——
   * 截图现在是上游 `electron-screenshots`（HANDOFF §11），渲染端只需要「发起/结束」
   * 与「按窗口抓图」这几条。
   *
   * 为什么这里是裸 `ipcRenderer` 而不是 typedInvoke：**这些通道不在登记册里**
   * （ipc-contract 没有 screenshot:* 条目），且主进程签名是位置参数
   * （`captureWindow(windowId, scaleFactor)`），单对象约定套不上 —— 属 §8 的剩余清单。
   *
   * `history.*` 那一整组（11 个方法）已删除：它们指向的 `screenshot:history:*`
   * 通道，主进程 `registerScreenshotHistoryHandlers` 从来没有被调用过（handler
   * 从未注册），renderer 也没有任何调用方。留着就是 11 个「调用即永久挂起」的悬空 API。
   */
  screenshot: {
    startCapture: (): Promise<ShotOkRes> => ipcRenderer.invoke('screenshot:startCapture'),
    endCapture: (): Promise<ShotOkRes> => ipcRenderer.invoke('screenshot:endCapture'),
    // ── 按窗口抓图（上游没有这个能力；渲染端暂无入口，账见 §11）──
    getWindowList: async (): Promise<ShotWindowListRes> => {
      try {
        const windows = (await ipcRenderer.invoke(
          'screenshot:getWindowList'
        )) as ScreenshotWindowInfo[]
        return { success: true, windows }
      } catch (error) {
        return { success: false, windows: [], error: (error as Error).message }
      }
    },
    captureWindow: async (
      windowId: string,
      scaleFactor?: number
    ): Promise<ShotWindowCaptureRes> => {
      // 主进程只给「有内容」或 null，失败原因在这层补齐：视图要能说明为什么没截到
      const captured = (await ipcRenderer.invoke(
        'screenshot:captureWindow',
        windowId,
        scaleFactor
      )) as {
        imageUrl: string
        bounds: { x: number; y: number; width: number; height: number }
        scaleFactor: number
      } | null
      if (!captured) return { success: false, error: '未捕获到该窗口的图像' }
      return { success: true, ...captured }
    }
  },
  // 截图库 OCR 索引（V4 P1-10）
  shotIndex: {
    status: () => typedInvoke('shotidx:status'),
    scan: () => typedInvoke('shotidx:scan'),
    search: (
      query: IpcRequest<'shotidx:search'>['query'],
      ensure?: IpcRequest<'shotidx:search'>['ensure']
    ) => typedInvoke('shotidx:search', { query, ensure }),
    pastePath: (filePath: IpcRequest<'shotidx:pastePath'>['filePath']) =>
      typedInvoke('shotidx:pastePath', { filePath }),
    pasteLatest: () => typedInvoke('shotidx:pasteLatest'),
    onChanged: (cb: () => void) => {
      const listener = (): void => cb()
      ipcRenderer.on('shotidx:changed', listener)
      return () => ipcRenderer.removeListener('shotidx:changed', listener)
    }
  },
  // 系统日历只读（V4 P0-1 批次4）
  calendar: {
    status: () => typedInvoke('calendar:status'),
    requestAccess: () => typedInvoke('calendar:requestAccess'),
    next: () => typedInvoke('calendar:next'),
    schedule: () => typedInvoke('calendar:schedule'),
    createEvent: (input: { title: string; startMs: number; endMs: number }) =>
      typedInvoke('calendar:createEvent', input),
    // P-3：修改/删除日程（SchedulePage 详情动作）
    updateEvent: (input: { id: string; title: string; startMs: number; endMs: number }) =>
      typedInvoke('calendar:updateEvent', input),
    deleteEvent: (id: string) => typedInvoke('calendar:deleteEvent', { id })
  },
  // 轻量多设备同步（V4 批次6）
  dataSync: {
    status: () => typedInvoke('syncdata:status'),
    push: () => typedInvoke('syncdata:push'),
    pull: () => typedInvoke('syncdata:pull')
  },
  // Hyper Key（V4 P1-8 方案 A：hidutil Caps→F18 + uiohook 组合）
  hyperKey: {
    getConfig: () => typedInvoke('launcher:hyperkey:getConfig'),
    setEnabled: (enabled: boolean) => typedInvoke('launcher:hyperkey:setEnabled', { enabled }),
    setQuickPress: (action: 'toggle' | 'escape' | 'caps' | 'nothing') =>
      typedInvoke('launcher:hyperkey:setQuickPress', { action })
  },
  // 使用统计（最近使用 + 收藏 + 频次）
  usage: {
    recordUse: (moduleId: string) => typedInvoke('usage:recordUse', { moduleId }),
    getRecent: (limit?: number) => typedInvoke('usage:getRecent', { limit }),
    getStats: () => typedInvoke('usage:getStats'),
    clearRecent: () => typedInvoke('usage:clearRecent'),
    addFavorite: (moduleId: string) => typedInvoke('usage:addFavorite', { moduleId }),
    removeFavorite: (moduleId: string) => typedInvoke('usage:removeFavorite', { moduleId }),
    isFavorite: (moduleId: string) => typedInvoke('usage:isFavorite', { moduleId }),
    getFavorites: () => typedInvoke('usage:getFavorites'),
    toggleFavorite: (moduleId: string) => typedInvoke('usage:toggleFavorite', { moduleId })
  },
  // 自动更新
  update: {
    check: () => typedInvoke('update:check'),
    download: () => typedInvoke('update:download'),
    install: () => typedInvoke('update:install'),
    getStatus: () => typedInvoke('update:getStatus'),
    getCurrentVersion: () => typedInvoke('update:getCurrentVersion'),
    onEvent: (cb: (payload: UpdateEvent) => void) => {
      const listener = (_e: unknown, payload: UpdateEvent): void => cb(payload)
      ipcRenderer.on('update:event', listener)
      return () => ipcRenderer.removeListener('update:event', listener)
    }
  },
  // System info (userData path, legacy archive dir)
  system: {
    info: () => typedInvoke('system:info'),
    hardware: () => typedInvoke('system:hardware'),
    openPath: (p: IpcRequest<'system:openPath'>['p']) => typedInvoke('system:openPath', { p }),
    showItemInFolder: (p: IpcRequest<'system:showItemInFolder'>['p']) =>
      typedInvoke('system:showItemInFolder', { p }),
    openExternal: (url: IpcRequest<'system:openExternal'>['url']) =>
      typedInvoke('system:openExternal', { url }),
    frontmostApp: () => typedInvoke('system:frontmostApp')
  },
  // platform 命名空间已删（2026-09-25）：三条通道（setDockBadge/setProgressBar/
  // requestUserAttention）渲染端零调用方，主进程内部由 tray / PomodoroIntegrationService
  // 直调 utils/platform.ts，handler 文件 ipc/platform.ts 连注册调用都没有 —— 全链死代码。
  // macOS 权限面板（P-3.5）：状态 / 申请 / 跳转系统设置
  permissions: {
    probe: () => typedInvoke('permissions:probe'),
    request: (id: 'accessibility' | 'calendar' | 'screenRecording') =>
      typedInvoke('permissions:request', { id }),
    openSettings: (id: 'accessibility' | 'calendar' | 'screenRecording' | 'privacy') =>
      typedInvoke('permissions:openSettings', { id })
  },
  // 窗口切换（阶段3.3b）
  windows: {
    list: () => typedInvoke('windows:list'),
    activate: (pid: number, title: string, occurrence?: number) =>
      typedInvoke('windows:activate', { pid, title, occurrence })
  },
  // 进程查杀（Kill Process，Raycast parity）
  process: {
    list: () => typedInvoke('process:list'),
    kill: (pid: number) => typedInvoke('process:kill', { pid })
  },
  // 菜单栏项搜索（Raycast parity）
  menuBar: {
    list: () => typedInvoke('menubar:list'),
    trigger: (segments: string[], title: string) =>
      typedInvoke('menubar:trigger', { segments, title })
  },
  // 回收站管理（阶段3.3c）
  trash: {
    list: () => typedInvoke('trash:list'),
    empty: () => typedInvoke('trash:empty'),
    restore: (itemPath: string) => typedInvoke('trash:restore', { itemPath }),
    delete: (itemPath: string) => typedInvoke('trash:delete', { itemPath }),
    open: () => typedInvoke('trash:open')
  },
  // 词典（阶段3.3d）
  dictionary: {
    open: (word: string) => typedInvoke('dictionary:open', { word }),
    query: (word: string) => typedInvoke('dictionary:query', { word })
  },
  // 日志 / 反馈
  log: {
    export: () => typedInvoke('log:export'),
    getMode: () => typedInvoke('log:getMode'),
    setMode: (mode: TelemetryMode) => typedInvoke('log:setMode', { mode }),
    // B52①：渲染端日志进主进程环形缓冲（console 桥调用，fire-and-forget）
    add: (
      level: 'debug' | 'info' | 'warn' | 'error',
      scope: string,
      message: string,
      error?: { message: string; stack?: string }
    ) => typedInvoke('log:add', { level, scope, message, error })
  },
  // 主进程菜单 / dock / tray 跳转订阅
  onAppOpenModule: (cb: (e: { moduleId: string; path: string }) => void): (() => void) => {
    const l = (_e: unknown, payload: unknown): void =>
      cb(payload as { moduleId: string; path: string })
    ipcRenderer.on('app:openModule', l)
    return () => ipcRenderer.removeListener('app:openModule', l)
  },
  // B56-5：片段变更广播（主进程所有变异通道后推给全部窗口）
  onSnippetsChanged: (cb: () => void): (() => void) => {
    const l = (): void => cb()
    ipcRenderer.on('snippets:changed', l)
    return () => ipcRenderer.removeListener('snippets:changed', l)
  },
  onAppOpenCommandPalette: (cb: () => void): (() => void) => {
    const l = (): void => cb()
    ipcRenderer.on('app:openCommandPalette', l)
    return () => ipcRenderer.removeListener('app:openCommandPalette', l)
  },
  onAppOpenSettings: (cb: () => void): (() => void) => {
    const l = (): void => cb()
    ipcRenderer.on('app:openSettings', l)
    return () => ipcRenderer.removeListener('app:openSettings', l)
  },
  onAppOpenAbout: (cb: () => void): (() => void) => {
    const l = (): void => cb()
    ipcRenderer.on('app:openAbout', l)
    return () => ipcRenderer.removeListener('app:openAbout', l)
  },
  // 平台特性
  // 数据迁移中心
  migration: {
    listArchives: () => typedInvoke('migration:listArchives'),
    deleteArchive: (archivePath: string) => typedInvoke('migration:deleteArchive', { archivePath }),
    restoreArchive: (archivePath: string) =>
      typedInvoke('migration:restoreArchive', { archivePath }),
    exportDb: () => typedInvoke('migration:exportDb'),
    importDb: () => typedInvoke('migration:importDb'),
    factoryReset: () => typedInvoke('migration:factoryReset')
  },
  // 云端整库备份（WebDAV 加密快照；密码不落盘，仅本次调用使用）
  cloudBackup: {
    list: () => typedInvoke('cloudBackup:list'),
    backup: (password: string) => typedInvoke('cloudBackup:backup', { password }),
    restore: (password: string, fileName?: string) =>
      typedInvoke('cloudBackup:restore', { password, fileName })
  },
  // 启动器胶囊窗（实现在 ./launcher.ts）
  launcher: launcherApi,
  // 统一动作执行端（#4：与窗口无关的动作由 main 注册表分发，胶囊/⌘K/热键/托盘共用）
  action: {
    invoke: (action: IpcRequest<'action:invoke'>['action']) =>
      typedInvoke('action:invoke', { action })
  },
  // 文件索引（#9，macOS / Windows）：状态 / 范围管理 / 重建
  fileIndex: {
    status: () => typedInvoke('fileIndex:status'),
    addScope: () => typedInvoke('fileIndex:addScope'),
    removeScope: (dir: string) => typedInvoke('fileIndex:removeScope', { dir }),
    rebuild: () => typedInvoke('fileIndex:rebuild'),
    setHidden: (value: boolean) => typedInvoke('fileIndex:setHidden', { value })
  },
  // 剪贴板历史（阶段B：胶囊内联页数据源；主进程 1s 轮询，会话内有效）
  // 脚本命令目录（P-3 2.7）：userData/scripts 平铺脚本 → 根搜索
  scriptCmds: {
    list: () => typedInvoke('scriptCmds:list'),
    run: (id: string) => typedInvoke('scriptCmds:run', { id }),
    openDir: () => typedInvoke('scriptCmds:openDir')
  },
  clipHist: {
    list: () => typedInvoke('cliphist:list'),
    // P-3：置顶条目投影（空态建议；主进程内 filter+截断）
    listPinned: (limit?: number) => typedInvoke('cliphist:listPinned', { limit }),
    // B53-3a：主进程侧搜索（根搜索每击键），最小投影
    search: (query: string, limit?: number) => typedInvoke('cliphist:search', { query, limit }),
    copy: (id: IpcRequest<'cliphist:copy'>['id']) => typedInvoke('cliphist:copy', { id }),
    remove: (id: IpcRequest<'cliphist:remove'>['id']) => typedInvoke('cliphist:remove', { id }),
    clear: () => typedInvoke('cliphist:clear'),
    togglePin: (id: IpcRequest<'cliphist:togglePin'>['id']) =>
      typedInvoke('cliphist:togglePin', { id }),
    // 条目备注关键词（P0-3：补充索引，搜索可命中）
    setKeywords: (
      id: IpcRequest<'cliphist:setKeywords'>['id'],
      keywords: IpcRequest<'cliphist:setKeywords'>['keywords']
    ) => typedInvoke('cliphist:setKeywords', { id, keywords }),
    getEnabled: () => typedInvoke('cliphist:getEnabled'),
    setEnabled: (on: IpcRequest<'cliphist:setEnabled'>['on']) =>
      typedInvoke('cliphist:setEnabled', { on }),
    pasteBack: (id: IpcRequest<'cliphist:pasteBack'>['id']) =>
      typedInvoke('cliphist:pasteBack', { id }),
    // 识别图片条目中的二维码，文本回填剪贴板（V4 P1-12 批次3）
    decodeQr: (id: IpcRequest<'cliphist:decodeQr'>['id']) =>
      typedInvoke('cliphist:decodeQr', { id }),
    getBlockedApps: () => typedInvoke('cliphist:getBlockedApps'),
    setBlockedApps: (apps: IpcRequest<'cliphist:setBlockedApps'>['apps']) =>
      typedInvoke('cliphist:setBlockedApps', { apps }),
    startPasteSequence: (id: IpcRequest<'cliphist:startPasteSequence'>['id']) =>
      typedInvoke('cliphist:startPasteSequence', { id }),
    pasteNext: () => typedInvoke('cliphist:pasteNext')
  },
  // AI 服务（P0-3：OpenAI 兼容 API + 流式响应 + 对话历史 + 模型预设）
  ai: createAiApi(),
  // WP8-01：本地使用指标（只读/导出/清空；record 供渲染端动作埋点）
  metrics: {
    record: (
      event: IpcRequest<'metrics:record'>['event'],
      props?: IpcRequest<'metrics:record'>['props']
    ) => typedInvoke('metrics:record', { event, ...(props ? { props } : {}) }),
    list: (limit?: number) =>
      typedInvoke('metrics:list', { ...(limit !== undefined ? { limit } : {}) }),
    stats: () => typedInvoke('metrics:stats'),
    exportJson: () => typedInvoke('metrics:exportJson'),
    clear: () => typedInvoke('metrics:clear')
  },
  // 轻量笔记（Notes）
  notes: {
    list: (filter: IpcRequest<'notes:list'>['filter']) => typedInvoke('notes:list', { filter }),
    get: (id: string) => typedInvoke('notes:get', { id }),
    create: (data: IpcRequest<'notes:create'>) => typedInvoke('notes:create', data),
    update: (
      id: IpcRequest<'notes:update'>['id'],
      updates: IpcRequest<'notes:update'>['updates']
    ) => typedInvoke('notes:update', { id, updates }),
    trash: (id: string) => typedInvoke('notes:trash', { id }),
    restore: (id: string) => typedInvoke('notes:restore', { id }),
    delete: (id: string) => typedInvoke('notes:delete', { id }),
    emptyTrash: () => typedInvoke('notes:emptyTrash'),
    togglePin: (id: string) => typedInvoke('notes:togglePin', { id }),
    stats: () => typedInvoke('notes:stats'),
    folders: () => typedInvoke('notes:folders'),
    createFolder: (name: string) => typedInvoke('notes:createFolder', { name }),
    renameFolder: (
      id: IpcRequest<'notes:renameFolder'>['id'],
      name: IpcRequest<'notes:renameFolder'>['name']
    ) => typedInvoke('notes:renameFolder', { id, name }),
    deleteFolder: (id: string) => typedInvoke('notes:deleteFolder', { id })
  },
  // 提醒事项
  reminders: {
    list: (filter: IpcRequest<'reminders:list'>['filter']) =>
      typedInvoke('reminders:list', { filter }),
    get: (id: string) => typedInvoke('reminders:get', { id }),
    create: (data: IpcRequest<'reminders:create'>) => typedInvoke('reminders:create', data),
    update: (
      id: IpcRequest<'reminders:update'>['id'],
      patch: IpcRequest<'reminders:update'>['patch']
    ) => typedInvoke('reminders:update', { id, patch }),
    complete: (id: string) => typedInvoke('reminders:complete', { id }),
    uncomplete: (id: string) => typedInvoke('reminders:uncomplete', { id }),
    remove: (id: string) => typedInvoke('reminders:remove', { id }),
    countActive: () => typedInvoke('reminders:countActive')
  },
  // 浮动笔记
  floatingNote: {
    toggle: () => typedInvoke('floatingNote:toggle'),
    show: () => typedInvoke('floatingNote:show'),
    hide: () => typedInvoke('floatingNote:hide'),
    isVisible: () => typedInvoke('floatingNote:isVisible')
  },
  // 命令别名（P2-8：用户自定义命令别名，搜索时匹配）
  alias: {
    getAll: () => typedInvoke('alias:getAll'),
    get: (commandKey: string) => typedInvoke('alias:get', { commandKey }),
    set: (commandKey: string, alias: string) => typedInvoke('alias:set', { commandKey, alias }),
    remove: (commandKey: string, alias: string) =>
      typedInvoke('alias:remove', { commandKey, alias })
  },
  // 搜索历史（P2-9：空查询时展示最近搜索，可点击复用）
  searchHistory: {
    get: () => typedInvoke('search:history:get'),
    add: (query: string) => typedInvoke('search:history:add', { query }),
    clear: () => typedInvoke('search:history:clear')
  },
  // 浏览器标签（P1-5：Chrome/Safari 标签搜索与切换，macOS）
  browserTabs: {
    list: () => typedInvoke('browser:tabs:list'),
    activate: (tab: IpcRequest<'browser:tabs:activate'>['tab']) =>
      typedInvoke('browser:tabs:activate', { tab })
  },
  // 系统命令 / 窗口管理（M2）
  sysCmd: {
    run: (id: string) => typedInvoke('systemcmd:run', { id }),
    ids: () => typedInvoke('systemcmd:ids')
  },
  // 文件搜索（M5.3，mac mdfind）
  fileSearch: {
    query: (
      q: string,
      limit?: number,
      opts?: { mode?: 'name' | 'content'; onlyIn?: string | undefined; indexOnly?: boolean }
    ) => typedInvoke('find:files', { query: q, limit, opts }),
    reveal: (filePath: string) => typedInvoke('find:reveal', { filePath })
  },
  // E2E 探针计数（仅 FROND_E2E=1 时主进程注册了该通道；生产调用会 reject）
  e2e: {
    probeCounts: () => typedInvoke('e2e:probeCounts')
  },
  // 专注护盾（应用屏蔽）
  focusShield: {
    getConfig: () => typedInvoke('focus-shield:getConfig'),
    setConfig: (patch: IpcRequest<'focus-shield:setConfig'>) =>
      typedInvoke('focus-shield:setConfig', patch),
    setActive: (active: IpcRequest<'focus-shield:setActive'>['active']) =>
      typedInvoke('focus-shield:setActive', { active }),
    temporaryAllow: () => typedInvoke('focus-shield:temporaryAllow'),
    currentState: () => typedInvoke('focus-shield:currentState'),
    onInfo: (
      callback: (payload: { appName: string; pattern: string; kind: string; url?: string }) => void
    ) => {
      // 载荷形状由 API 声明（现为 focusShield.currentState 派生）决定，这里不再抄一份
      const listener = (
        _e: Electron.IpcRendererEvent,
        payload: Parameters<typeof callback>[0]
      ): void => callback(payload)
      ipcRenderer.on('focus-shield:info', listener)
      return () => {
        ipcRenderer.removeListener('focus-shield:info', listener)
      }
    }
  },
  // 文件夹 API
  folder: {
    getFolders: () => typedInvoke('folder:getFolders'),
    getFolderTree: () => typedInvoke('folder:getFolderTree'),
    getFolderById: (id: string) => typedInvoke('folder:getFolderById', { id }),
    getFoldersByParentId: (parentId: string | null) =>
      typedInvoke('folder:getFoldersByParentId', { parentId }),
    // 通用另存为对话框（导出类通道的写盘路径由此签发）
    selectSavePath: (req?: IpcRequest<'folder:selectSavePath'>) =>
      typedInvoke('folder:selectSavePath', req ?? {}),
    addFolder: (folder: IpcRequest<'folder:addFolder'>) => typedInvoke('folder:addFolder', folder),
    updateFolder: (
      id: IpcRequest<'folder:updateFolder'>['id'],
      updates: IpcRequest<'folder:updateFolder'>['updates']
    ) => typedInvoke('folder:updateFolder', { id, updates }),
    deleteFolder: (id: string) => typedInvoke('folder:deleteFolder', { id }),
    updateFolderOrder: (
      folderId: IpcRequest<'folder:updateFolderOrder'>['folderId'],
      newParentId: IpcRequest<'folder:updateFolderOrder'>['newParentId'],
      newOrderIndex: IpcRequest<'folder:updateFolderOrder'>['newOrderIndex']
    ) => typedInvoke('folder:updateFolderOrder', { folderId, newParentId, newOrderIndex }),
    canMoveFolder: (
      folderId: IpcRequest<'folder:canMoveFolder'>['folderId'],
      targetParentId: IpcRequest<'folder:canMoveFolder'>['targetParentId']
    ) => typedInvoke('folder:canMoveFolder', { folderId, targetParentId })
  },
  // 创建新窗口
  createNewWindow: (route: string) => typedInvoke('create-new-window', { route }),
  // 监听路由导航消息
  onNavigateToRoute: (callback: (route: string) => void) => {
    const listener = (_event: unknown, route: string): void => callback(route)
    ipcRenderer.on('navigate-to-route', listener)
    // 与其他 on* API 一致：返回退订函数，不误伤同通道其他订阅者
    return (): void => {
      ipcRenderer.removeListener('navigate-to-route', listener)
    }
  },
  // 屏幕录制相关 API
  // 录制新通道（SQLite rec_recordings 链路）：与 index.d.ts 的 RecordingAPI 对应
  // 录制历史相关 API
  // 录制设置相关 API
  // 标记相关 API
  // 视频剪辑相关 API
  // 通知相关 API
  notification: {
    // 通用通知
    show: (
      type: IpcRequest<'notification:show'>['type'],
      title: string,
      body: string,
      options?: IpcRequest<'notification:show'>['options']
    ) => typedInvoke('notification:show', { type, title, body, options }),
    // 番茄钟通知
    pomodoro: (type: 'start' | 'break' | 'complete' | 'pause' | 'remind', message?: string) =>
      typedInvoke('notification:pomodoro', { type, message }),
    // 屏幕录制通知
    recording: (type: 'start' | 'stop' | 'error', message?: string) =>
      typedInvoke('notification:recording', { type, message }),
    // 信息通知
    info: (title: string, body: string, options?: IpcRequest<'notification:info'>['options']) =>
      typedInvoke('notification:info', { title, body, options }),
    // 成功通知
    success: (
      title: string,
      body: string,
      options?: IpcRequest<'notification:success'>['options']
    ) => typedInvoke('notification:success', { title, body, options }),
    // 警告通知
    warning: (
      title: string,
      body: string,
      options?: IpcRequest<'notification:warning'>['options']
    ) => typedInvoke('notification:warning', { title, body, options }),
    // 错误通知
    error: (title: string, body: string, options?: IpcRequest<'notification:error'>['options']) =>
      typedInvoke('notification:error', { title, body, options }),
    // 关闭通知
    close: (id: number) => typedInvoke('notification:close', { id }),
    // 关闭所有通知
    closeAll: () => typedInvoke('notification:closeAll'),
    // B10：订阅通知的点击/关闭事件（{ id, kind }）；返回取消订阅函数
    onEvent: (cb: (e: { id: number; kind: 'click' | 'close' }) => void) => {
      const listener = (
        _e: Electron.IpcRendererEvent,
        payload: { id: number; kind: 'click' | 'close' }
      ): void => cb(payload)
      ipcRenderer.on('notification:event', listener)
      return () => ipcRenderer.removeListener('notification:event', listener)
    }
  }
}
// 使用 `contextBridge` API 将 Electron API 暴露给渲染进程
// 仅在启用上下文隔离时使用，否则直接添加到 DOM 全局对象
if (process.contextIsolated) {
  try {
    // 不暴露 @electron-toolkit/preload 的 electronAPI（含原始 ipcRenderer，通道名任意）
    contextBridge.exposeInMainWorld('api', api)
    // PR-4: cursor 位置推送（main → renderer 单向事件）
    // 用 window.dispatchEvent 把 IPC 消息桥到 DOM CustomEvent，
    // 因为 contextBridge 不能直接 expose ipcRenderer.on。
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.api = api
}
/** 渲染端 Window.api 的类型来源：由 api 对象推导，index.d.ts 以 import() 引用（type-only，构建期擦除） */
export type FrondPreloadApi = typeof api
