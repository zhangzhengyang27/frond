/**
 * IPC 契约 · 启动器 / 插件面 / 文件索引（2026-12-02 自 ipc-contract.ts 拆出，C3-6）
 */
import type {
  AutomationTaskView,
  CommandHotkeySpec,
  DevPluginInfo,
  ExpansionConfig,
  HotkeyConfig,
  HotkeyConflicts,
  HyperKeyConfig,
  InstalledPlugin,
  MainAction,
  MarketItem,
  PluginCtx,
  PluginSearchItemStored,
  PluginStateSnapshot,
  Quicklink,
  SyncConfig,
  SyncRunResult
} from './contract-types'
import type { LinkPreview } from '../linkPreview'
import type { ContextCaptureConfig } from '../contextCapture'
import type { PluginContextActionDef } from '../plugin-protocol'
import type { ActionResult } from '../wire/plugins'

export interface LauncherIpc {
  // ─────────── 启动器（launcher:* / plugapi:* / fileIndex:* / action:invoke）───────────
  // res 尽量写成 ReturnType<typeof 真实函数>：这些通道的返回值就是仓库/服务层的返回类型，
  // 在登记册里再抄一份只会造出第二个真相（pomodoro 家族已验证编译器能抓到这种漂移）。
  'launcher:listPlugins': { req: void; res: InstalledPlugin[] }
  /** B3 链接预览：选中时按需抓（带缓存），不支持 / 抓不到返回 null 或 status='error' */
  'launcher:linkPreview': { req: { url: string }; res: LinkPreview | null }
  'launcher:perf': { req: void; res: { lastShowLatencyMs: number } }
  /** P-1.3 keep-open：钉住时失焦不隐藏（会话级，窗口销毁复位） */
  'launcher:setPinned': { req: { pinned: boolean }; res: { pinned: boolean } }
  /** 应用包元数据（只认绝对路径下的 .app，见 main/ipc/applications.ts） */
  'applications:readInfo': {
    req: { appPath: string }
    res: {
      bundleId: string | null
      version: string | null
      buildVersion: string | null
      executable: string | null
      modifiedMs: number | null
    }
  }
  'launcher:installFromFolder': {
    req: { dirPath: string }
    res: { success: boolean; plugin?: InstalledPlugin; error?: string }
  }
  'launcher:market:list': { req: void; res: MarketItem[] }
  /** 索引来源与新鲜度（打包索引路径 / 远程地址 / 上次拉取时间 / 被挡条目） */
  'launcher:market:indexInfo': {
    req: void
    res: {
      localFile: string
      remoteUrl: string
      remoteFetchedAt: number | null
      remoteCount: number
      shadowed: string[]
    }
  }
  'launcher:market:setIndexUrl': {
    req: { url: string }
    res: { ok: boolean; error?: string }
  }
  'launcher:market:refreshIndex': {
    req: void
    res: { ok: boolean; count: number; shadowed: string[]; fetchedAt?: number; error?: string }
  }
  'launcher:market:install': {
    req: { entryId: string }
    res: {
      success: boolean
      plugin?: InstalledPlugin
      error?: string
      blocked?: boolean
      addedPermissions?: string[]
    }
  }
  'launcher:market:update': {
    req: { entryId: string }
    res: {
      success: boolean
      plugin?: InstalledPlugin
      error?: string
      blocked?: boolean
      addedPermissions?: string[]
    }
  }
  /** P-3.2：已装插件可更新清单（插件中心徽标数据源；bundled 来源由启动链自动处理） */
  'launcher:pluginUpdates:list': {
    req: void
    res: Array<{
      id: string
      name: string
      currentVersion?: string
      newVersion?: string
      source: MarketItem['source']
    }>
  }
  // ─────────── 脚本命令目录（P-3 2.7：userData/scripts 平铺 .sh/.ps1 → 根搜索）───────────
  'scriptCmds:list': {
    req: void
    res: Array<{ id: string; name: string; description: string; path: string; mtimeMs: number }>
  }
  'scriptCmds:run': {
    req: { id: string }
    res: { ok: boolean; output?: string; error?: string }
  }
  'scriptCmds:openDir': { req: void; res: { ok: boolean; error?: string } }
  'launcher:devPlugins:list': { req: void; res: DevPluginInfo[] }
  'launcher:devPlugins:add': {
    req: { dirPath: string }
    res: { ok: false; error: string } | { ok: boolean; error?: string; plugin?: InstalledPlugin }
  }
  'launcher:devPlugins:remove': {
    req: { pluginId: string }
    res: { ok: boolean; error?: string }
  }
  'launcher:devPlugins:setAutoReload': {
    req: { pluginId: string; autoReload: boolean }
    res: Awaited<{ ok: boolean; error?: string }>
  }
  'launcher:devPlugins:reload': {
    req: { pluginId: string }
    res: Promise<{ ok: boolean; error?: string; plugin?: InstalledPlugin }>
  }
  'launcher:hyperkey:getConfig': { req: void; res: HyperKeyConfig }
  'launcher:hyperkey:setEnabled': {
    req: { enabled: boolean }
    res: { ok: boolean; config: HyperKeyConfig; error?: string }
  }
  'launcher:hyperkey:setQuickPress': {
    /** 任意输入都被 normalizeQuickPress 收敛，故 req 侧不做类型承诺 */
    req: { action: unknown }
    res: { ok: true; config: HyperKeyConfig }
  }
  'launcher:pluginDevtools': {
    req: { pluginId: string }
    res: { success: boolean; error?: string }
  }
  'launcher:removePlugin': { req: { pluginId: string }; res: { success: boolean; error?: string } }
  'launcher:getPluginState': {
    req: void
    // 形状单一来源 = runtime 的 PluginStateSnapshot（推送 launcher:plugin-changed 同一形状）
    res: PluginStateSnapshot
  }
  'launcher:setPluginEnabled': {
    req: { pluginId: string; enabled: boolean }
    res: { success: boolean; plugin?: InstalledPlugin }
  }
  'launcher:selectPluginFolder': {
    req: void
    res: { success: boolean; canceled?: boolean; dirPath?: string | undefined }
  }
  'launcher:hotkeys:getConfig': { req: void; res: HotkeyConfig }
  'launcher:hotkeys:getConflicts': { req: void; res: HotkeyConflicts }
  /** WP2-02：系统级上下文捕获配置（开关 + 敏感应用黑名单） */
  'launcher:contextCapture:getConfig': { req: void; res: ContextCaptureConfig }
  'launcher:contextCapture:setConfig': {
    req: Partial<ContextCaptureConfig>
    res: { ok: boolean; config: ContextCaptureConfig }
  }
  /** WP2-03：插件声明的上下文动作（已按启用状态 + ai.run 权限过滤） */
  'launcher:contextActions:list': { req: void; res: PluginContextActionDef[] }
  'launcher:contextActions:authorize': {
    req: { pluginId: string; actionId: string }
    res: {
      ok: boolean
      error?: 'unknown' | 'disabled' | 'permission' | 'rate-limit'
    }
  }
  'launcher:hotkeys:setMain': {
    req: { accelerator: string }
    res: { ok: boolean; error?: string; config?: HotkeyConfig }
  }
  'launcher:hotkeys:setScreenshot': {
    /** '' = 关闭截图热键；未设置时主进程用默认值 ⌥⇧S 兜 */
    req: { accelerator: string }
    res: {
      ok: boolean
      error?: string
      config?: HotkeyConfig
      conflicts?: { main: boolean; screenshot: boolean; commands: string[] }
    }
  }
  'launcher:hotkeys:setSelectionAI': {
    /** '' = 关闭划词 Quick AI；未设置时主进程用默认值 ⌘⇧Space 兜 */
    req: { accelerator: string }
    res: {
      ok: boolean
      error?: string
      config?: HotkeyConfig
      conflicts?: HotkeyConflicts
    }
  }
  'launcher:hotkeys:setCommand': {
    req: { accelerator: string; spec: CommandHotkeySpec | null }
    res: { ok: true; config: HotkeyConfig; registered: string[] } | { ok: false; error: string }
  }
  'launcher:hotkeys:setChord': {
    req: { letter: string; spec: CommandHotkeySpec | null }
    res: { ok: boolean; error?: string; config?: HotkeyConfig }
  }
  'action:invoke': {
    /** 主进程仍按未信任输入校验（createDispatchMainAction 逐字段判型），这里声明的是调用方该发的形状 */
    req: { action: MainAction }
    res: ActionResult
  }
  'launcher:pluginSearchItems:list': { req: void; res: PluginSearchItemStored[] }
  'fileIndex:status': {
    req: void
    res: {
      status: 'disabled' | 'scanning' | 'ready' | 'capped' | 'error'
      files: number
      scopes: string[]
      lastFullScan: number | null
      error: string | null
      hidden: boolean
      unavailable: Array<{ root: string; reason: string }>
    }
  }
  'fileIndex:addScope': {
    req: void
    res: { ok: boolean; canceled?: boolean; scopes?: string[] }
  }
  'fileIndex:removeScope': { req: { dir: string }; res: { ok: true; scopes: string[] } }
  'fileIndex:rebuild': { req: void; res: { ok: true } }
  'fileIndex:setHidden': { req: { value: boolean }; res: void }
  'launcher:expansion:getConfig': {
    req: void
    res: ExpansionConfig & { triggerCount: number; hookAvailable: boolean }
  }
  'launcher:expansion:setConfig': {
    req: { patch: Partial<ExpansionConfig> }
    res: ExpansionConfig
  }
  'launcher:expansion:probe': {
    req: void
    res: { received: boolean; timeoutMs: number; hookAvailable: boolean }
  }
  'launcher:getPreference': {
    req: { pluginId: string; name: string }
    res: { ok: boolean; value?: unknown; error?: string }
  }
  'launcher:setPreference': {
    req: { pluginId: string; name: string; value: unknown }
    res: { ok: boolean; error?: string }
  }
  // ── 插件受控面（plugapi:*：preload/plugin.ts 暴露给插件，按 sender 解析身份）──
  'plugapi:submitSearchItems': {
    req: { items: unknown }
    res: { ok: boolean; error?: string }
  }
  'plugapi:getPreference': {
    req: { name: string }
    res: { ok: boolean; value?: unknown; error?: string } | { ok: false; error: string }
  }
  'plugapi:setPreference': {
    req: { name: string; value: unknown }
    res: { ok: boolean; error?: string } | { ok: false; error: string }
  }
  'plugapi:fetch': {
    req: {
      url: string
      init?: { method?: string; headers?: Record<string, string>; body?: string }
    }
    res:
      | { ok: boolean; status?: number; body?: string; contentType?: string; error?: string }
      | { ok: false; error: string }
  }
  /** push = 「我进下一层」（栈里留住当前层）；不带就是当前层重绘。id 是渲染端的稳定 key */
  'plugapi:renderList': {
    req: { items: unknown; push: boolean; id: string }
    res: { ok: boolean; error?: string }
  }
  /** 插件退一层（P-2④ 第二半）。depth = 退完剩下的栈深；第一层退不动，交给胶囊关插件 */
  'plugapi:popView': {
    req: void
    res: { ok: boolean; depth: number; error?: string }
  }
  'plugapi:clearList': { req: void; res: { ok: boolean } }
  'plugapi:renderView': {
    req: { view: unknown }
    res: { ok: boolean; count?: number; error?: string }
  }
  'plugapi:getContext': {
    req: void
    res: {
      pluginId: PluginCtx['plugin']['id']
      name: PluginCtx['plugin']['name']
      cmd: PluginCtx['cmd']
      args: PluginCtx['args']
    } | null
  }
  'plugapi:setExpandHeight': { req: { height: number }; res: boolean }
  'plugapi:setSubInput': { req: { placeholder: string }; res: boolean }
  'plugapi:notify': { req: { body: unknown }; res: boolean }
  /** 插件 showHud 轻提示（spec 3.3）：纯 UI 反馈无需 manifest 权限；主进程转 launcher:plugin-hud 推送胶囊 */
  'plugapi:hud': { req: { title: unknown }; res: boolean }
  'plugapi:copyText': { req: { text: unknown }; res: boolean }
  'plugapi:readText': { req: void; res: string }
  'plugapi:openPath': { req: { path: string }; res: boolean }
  /** open(url)（P-2.5）：交给系统浏览器，需 net 权限 + http/https/mailto 白名单 */
  'plugapi:openUrl': { req: { url: string }; res: boolean }
  /** Alert（P-2.5）：宿主原生模态框；回被按下的动作 id，无对应动作时 null。
   *  同插件同时只一条框，抢不到名额也回 null（与「用户没选」同一个返回值，插件侧不需要分支） */
  'plugapi:alert': {
    req: { title: string; message: string; actions: unknown[] }
    res: string | null
  }
  /** 一次取回声明过的全部偏好（P-2.5：getPreferenceValues） */
  // 插件登记自己的定时任务（P-2③「生命周期外执行」）：owner 由 handler 按 sender 定，
  // 插件传不进别人的身份，也只能排 mode:'action' 的命令
  'plugapi:scheduleList': { req: void; res: AutomationTaskView[] }
  'plugapi:scheduleAdd': {
    req: {
      label?: string
      cron: string
      cmd: string
      arguments?: Record<string, string>
    }
    res: { ok: boolean; id?: string; error?: string }
  }
  'plugapi:scheduleRemove': { req: { id: string }; res: { ok: boolean; error?: string } }
  'plugapi:listPreferences': {
    req: void
    res: { ok: boolean; values?: Record<string, unknown>; error?: string }
  }
  'plugapi:detach': { req: void; res: boolean }
  'plugapi:close': { req: void; res: boolean }
  'plugapi:dbPut': {
    req: { id: string; data: unknown }
    res: { id: string } | { error: string }
  }
  'plugapi:dbGet': { req: { id: string }; res: { id: string; data: unknown } | null }
  'plugapi:dbRemove': { req: { id: string }; res: { ok: boolean } | { error: string } }
  'plugapi:dbList': { req: void; res: Array<{ id: string; data: unknown; updatedAt: number }> }
  'launcher:plugin-form-submit': {
    req: { values: unknown }
    res: { ok: boolean; error?: string }
  }
  'launcher:plugin-run-action': {
    req: { pluginId: string; itemIndex: number; actionIndex: number }
    res: { ok: boolean; error?: string }
  }
  'launcher:quicklinks:list': { req: void; res: Quicklink[] }
  'launcher:quicklink:favicon': { req: { url: string }; res: string | null }
  'launcher:quicklinks:save': {
    req: { items: unknown[] }
    res: { success: true; removed: number }
  }
  'launcher:syncGetConfig': { req: void; res: SyncConfig }
  'launcher:syncSetConfig': { req: { config: SyncConfig }; res: { success: true } }
  'launcher:syncTest': {
    req: { configOverride?: SyncConfig | null }
    res: { ok: boolean; error?: string }
  }
  'launcher:syncBackup': { req: void; res: SyncRunResult }
  'launcher:syncRestore': { req: void; res: SyncRunResult }
}
