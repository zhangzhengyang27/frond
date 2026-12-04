/**
 * Frond · 胶囊主进程接线（C3 第三刀，2026-12-02 自 LauncherApp.vue 抽出）
 *
 * 这里只做一件事：把主进程的推送接到渲染态上，并在挂载时补齐冷启动的初次拉取。
 * 订阅必须先注册再异步加载（慢 IO 不能挡住监听）；每次唤起则按 Pop to Root 三态
 * 决定是否清现场，随后重拉命令表/建议。
 */
import { onUnmounted, type Ref } from 'vue'
import type { CommandEntry, FirstPartyPage } from '@shared/commands'
import type { AIContext } from '@shared/aiActions'
import type { PluginListItem } from '@shared/plugin-protocol'
import type { PopToRootMode } from '@shared/popToRoot'
import { shouldPopToRootOnShow } from '@shared/popToRoot'
import { addDocumentListener, addWindowListener } from './launcherInteractions'

type PluginSnapshot = NonNullable<Awaited<ReturnType<typeof window.api.launcher.getPluginState>>>

export interface LauncherIpcDeps {
  startCapsuleAppearance: () => () => void
  selectionText: Ref<string>
  selectionPanelOpen: Ref<boolean>
  /** WP2-02：主进程抓到文件/URL/图片时直接开动作面板；文本仍走 selectionText */
  openSelectionContext: (context: AIContext) => void
  searchBarRef: Ref<{ focus: () => void } | null>
  noteActivity: () => void
  pluginState: Ref<PluginSnapshot>
  firstPartyPage: Ref<unknown>
  popPage: () => void
  showShortcuts: Ref<boolean>
  onWindowKeydown: (e: KeyboardEvent) => void
  onWindowMouseMove: () => void
  onVisibilityChangeForIdle: () => void
  resetToSuggestions: () => void
  loadRegistryCommands: () => Promise<void>
  loadPopToRootMode: () => Promise<void>
  beginShowCycle: () => number
  pushedSince: (cycle: number) => boolean
  popToRootMode: Ref<PopToRootMode>
  getLastHiddenAt: () => number | null
  setLastHiddenAt: (v: number | null) => void
  query: Ref<string>
  selectedIndex: Ref<number>
  pageStack: Ref<unknown[]>
  actionPanelEntry: Ref<CommandEntry | null>
  exitHistoryNav: () => void
  exitArgSlots: () => void
  loadPluginCommands: () => Promise<void>
  loadMcpCommands: () => Promise<void>
  loadPluginSearchItems: () => Promise<void>
  loadScriptCommands: () => Promise<void>
  loadFallbackConfig: () => Promise<void>
  refreshSuggestions: () => Promise<void>
  refreshRecentUsage: () => Promise<void>
  enrichAliases: () => Promise<void>
  loadDynamicCommands: () => Promise<void>
  rerunSearch: () => void
  pushPage: (page: FirstPartyPage) => void
  openMcpTool: (entry: CommandEntry) => void
  /** B4 命令级深链：主进程转交 key + 参数，由宿主在命令表里解析后执行 */
  runDeepLink: (payload: { key: string; args: Record<string, string> }) => void
  declaredList: Ref<PluginListItem[] | null>
  declaredLoading: Ref<boolean>
  declaredEmptyMessage: Ref<string | null>
  pluginForm: Ref<unknown>
  tookSearchBox: (state: PluginSnapshot) => boolean
  pluginHud: Ref<{ show: (title: string) => void } | null>
}

export function useLauncherIpc(deps: LauncherIpcDeps) {
  const unsubscribers: Array<() => void> = []

  function mount(): void {
    // 密度档 / 玻璃档 / 紧凑模式：读偏好 → 应用到根元素（或上报主进程）→ 订阅变更，
    // 统一由 useCapsuleAppearance 管。注意它在 onMounted 里调而不是 setup 期：
    // 内部的 watch 会立刻求值 barOnlyMode。
    unsubscribers.push(deps.startCapsuleAppearance())
    // B1 · 系统级划词：主进程捕获选中文本 → 同一条 AI 管线（pushPage + queueInitial）
    unsubscribers.push(
      window.api.launcher.onSelectionAI(({ text, context }) => {
        if (context) {
          deps.openSelectionContext(context)
          return
        }
        if (!text?.trim()) return
        deps.selectionText.value = text
        deps.selectionPanelOpen.value = true
      })
    )
    deps.searchBarRef.value?.focus()
    // I7 面包屑点击 = 逐级返回（CapsulePage 经 CustomEvent 上抛，页面无需各自接线）
    const onBreadcrumbPop = (): void => {
      deps.noteActivity()
      if (deps.pluginState.value.open || !deps.firstPartyPage.value) return
      deps.popPage()
      deps.searchBarRef.value?.focus()
    }
    window.addEventListener('frond:launcher-pop', onBreadcrumbPop)
    unsubscribers.push(() => window.removeEventListener('frond:launcher-pop', onBreadcrumbPop))
    // 快捷键面板「按任意键关闭」：捕获阶段吞掉按键，避免面板开着时按键漏进底层输入框
    const onShortcutsAnyKey = (e: KeyboardEvent): void => {
      if (!deps.showShortcuts.value) return
      e.preventDefault()
      e.stopPropagation()
      deps.showShortcuts.value = false
    }
    window.addEventListener('keydown', onShortcutsAnyKey, { capture: true })
    unsubscribers.push(() =>
      window.removeEventListener('keydown', onShortcutsAnyKey, { capture: true })
    )
    // B1：数字直达 + Pop to Root 活动探测（键入/点击/鼠标移动/滚轮均重置 60s 计时）
    addWindowListener(unsubscribers, 'keydown', deps.onWindowKeydown)
    addWindowListener(unsubscribers, 'mousedown', () => deps.noteActivity())
    addWindowListener(unsubscribers, 'mousemove', deps.onWindowMouseMove, { passive: true })
    addWindowListener(unsubscribers, 'wheel', () => deps.noteActivity(), { passive: true })
    addDocumentListener(unsubscribers, 'visibilitychange', deps.onVisibilityChangeForIdle)
    deps.noteActivity()
    // 初始化：空查询展示建议
    deps.resetToSuggestions()
    // 阶段1.1：加载统一 Command Registry（应用扫描慢批的重跑走 onSlowBatch 钩子——
    // loadRegistryCommands 在快批后就 resolve，挂后面的时机是错的）
    void deps.loadRegistryCommands()
    // 先注册订阅（同步），再异步加载数据——避免慢速 IO（应用扫描）阻塞监听注册
    void deps.loadPopToRootMode()
    unsubscribers.push(
      window.api.launcher.onShown(() => {
        // Pop to Root 三态（V4 P0-3）：immediately 唤起即回根（Raycast 缺省行为）；
        // afterInterval 30s 内保留现场；manually 永不自动清。数据加载始终执行。
        const cycle = deps.beginShowCycle()
        void deps.loadPopToRootMode().then(() => {
          // 这一轮唤起里有人**显式**要过页面（⌘K 转交的 MCP 调用、openFirstParty）：
          // 那是比「唤起即回根」更新的用户意图。只让开这四行——后面的焦点、刷新、
          // 槽态清理照做（早退会把整块都跳掉，那是一次「什么都不刷新」的隐蔽回归）
          const keepRequestedPage = deps.pushedSince(cycle)
          if (
            !keepRequestedPage &&
            shouldPopToRootOnShow(deps.popToRootMode.value, deps.getLastHiddenAt(), Date.now())
          ) {
            deps.query.value = ''
            deps.selectedIndex.value = 0
            deps.pageStack.value = [] // 每次唤起回到根态（Raycast 行为）
            deps.actionPanelEntry.value = null
            deps.exitHistoryNav() // B1：唤起复位历史导航态
          }
          deps.setLastHiddenAt(null)
          // 槽态不能跨隐藏留着：这次隐藏可能是失焦（主进程直接 hide()，不走 hideWindow），
          // 回来时查询词已被清掉，chip 还在就等于挂着一条指向不明命令的填空条
          deps.exitArgSlots()
          deps.searchBarRef.value?.focus()
          deps.noteActivity() // B1：Pop to Root 计时从唤起重新开始
          // 常驻窗口：每次唤起刷新插件命令与建议（管理页装/停插件后立即生效）
          void deps.loadRegistryCommands().then(() => deps.enrichAliases())
          void deps.loadPluginCommands().then(() => deps.enrichAliases())
          // 工具清单缓存变便宜（一次 pref 读），每次唤起顺手重拉：
          // 连上服务器再回胶囊这条路本来就靠「唤起即重拉」，不靠推送也能对上
          void deps.loadMcpCommands().then(() => deps.enrichAliases())
          void deps.loadPluginSearchItems()
          // P-3 2.7：脚本目录由用户在盘上改，唤起即重拉（readdir 极便宜）
          void deps.loadScriptCommands()
          void deps.loadFallbackConfig()
          void deps.refreshSuggestions().then(() => {
            if (!deps.query.value.trim()) deps.resetToSuggestions()
          })
          void deps.refreshRecentUsage()
        })
      })
    )
    // ⌘K 等外部入口打开第一方内联页（主进程唤起胶囊后转发）
    unsubscribers.push(
      window.api.launcher.onOpenFirstParty((page) => {
        deps.exitArgSlots() // 外部入口（⌘K）插进来的页覆盖根列表：槽态与它互斥
        deps.pushPage(page)
        deps.query.value = ''
        deps.searchBarRef.value?.focus()
      })
    )
    // B4 命令级深链（frond://run/...）：主进程只负责唤起 + 转交，key 解不解析得了在宿主
    unsubscribers.push(
      window.api.launcher.onRunDeepLink((payload) => {
        deps.exitArgSlots() // 深链要执行的是另一条命令，旧槽态留着只会挡住它
        void Promise.resolve(deps.runDeepLink(payload)).catch((error: unknown) => {
          console.warn('[launcher] 深链执行失败：', error)
        })
      })
    )
    // ⌘K 面板把 MCP 调用转交过来（那边既没有参数格也没有结果页）：
    // 按它给的清单现场重建成一条命令，再走与胶囊回车完全同一条路
    unsubscribers.push(
      window.api.launcher.onRunMcpTool((p) => {
        const specs = p.argSpecs ?? []
        const entry: CommandEntry = {
          key: `mcp:${p.serverId}:${p.tool}`,
          icon: 'tools',
          title: p.tool,
          subtitle: p.serverLabel,
          badge: 'MCP',
          acceptsArgs: specs.length > 0,
          action: {
            type: 'mcpTool',
            serverId: p.serverId,
            serverLabel: p.serverLabel,
            tool: p.tool,
            args: specs
          }
        }
        deps.exitArgSlots() // 与 onOpenFirstParty 同一条规矩：内联页覆盖根列表，槽态与它互斥
        deps.openMcpTool(entry)
        deps.searchBarRef.value?.focus()
      })
    )
    // 握手：挂载后主动拉一次状态，兜住 mount 前丢失的一次性推送
    void window.api.launcher.getPluginState().then((state) => {
      if (state && state.open) {
        deps.pluginState.value = state
        deps.declaredList.value = state.declaredList ?? null
        deps.declaredLoading.value = state.declaredLoading === true
        deps.declaredEmptyMessage.value = state.declaredEmptyMessage ?? null
        deps.pluginForm.value = state.declaredForm ?? null
        deps.searchBarRef.value?.focus()
      }
    })
    unsubscribers.push(
      window.api.launcher.onPluginChanged((state) => {
        const wasOpen = deps.pluginState.value.open
        const wasTakenOver = deps.tookSearchBox(deps.pluginState.value)
        deps.pluginState.value = state
        // 声明式列表随插件状态同步（关闭即清空）；表单视图同步（#11 M2）
        deps.declaredList.value = state.open ? (state.declaredList ?? null) : null
        deps.declaredLoading.value = state.open && state.declaredLoading === true
        deps.declaredEmptyMessage.value = state.open ? (state.declaredEmptyMessage ?? null) : null
        deps.pluginForm.value = state.open ? (state.declaredForm ?? null) : null
        if (state.open && !wasOpen) {
          // 进入插件**且它真接管了胶囊**才清搜索词：Action 命令（headless）跑完就走，
          // 清词等于把用户刚搜出来的那一屏抹掉——Raycast 的 action 不碰搜索框
          if (deps.tookSearchBox(state)) {
            deps.query.value = ''
            deps.searchBarRef.value?.focus()
          }
        } else if (!state.open) {
          // 插件关闭：只有它生前占过搜索框，才需要把界面恢复成默认态
          if (wasTakenOver) deps.query.value = ''
          deps.searchBarRef.value?.focus()
        }
        // placeholder 更新等其余情况不动焦点，避免抢插件视图的交互
      })
    )
    // 声明式插件视图（列表/表单）只走 onPluginChanged 的整份快照：两条独立推送
    // 会让同一次更新过两遍 IPC，且后到的列表/placeholder 会把表单清掉
    // #5 插件双通道：searchable 插件提交新条目集 → 刷新合并缓存（当前查询激活则重跑）
    unsubscribers.push(
      window.api.launcher.onPluginSearchIndexUpdated(() => {
        // 重跑当前查询必须排在**拉取之后**：并行的话这一跑用的还是旧条目集，
        // 表现就是「插件提交了新条目，但搜索框里要再敲一个字才看得到」
        void deps.loadPluginSearchItems().then(() => deps.rerunSearch())
      })
    )
    // 命令表变了（插件装 / 卸 / 启停 / 市场更新，以及 MCP 工具清单变化）：
    // 两路都要重拉——以前只重拉插件那一路，于是「在设置页连上服务器，回到搜索框搜不到工具，
    // 收起再唤起才有」这条老毛病换到 MCP 身上又犯了一遍
    unsubscribers.push(
      window.api.launcher.onCommandTableChanged(() => {
        // MCP 那一路不能漏（注释说的「以及 MCP 工具清单变化」曾只停留在注释上）：
        // 推送一次 pref 读，代价可忽略；漏了就是「连上服务器回到搜索框搜不到工具」
        void Promise.all([
          deps.loadPluginCommands(),
          deps.loadRegistryCommands(),
          deps.loadMcpCommands()
        ]).then(async () => {
          await deps.enrichAliases()
          deps.rerunSearch()
        })
      })
    )

    // 插件 showHud（spec 3.3）：瞬时事件不进快照，独立通道直打 HUD 组件
    unsubscribers.push(
      window.api.launcher.onPluginHud(({ title }) => {
        deps.pluginHud.value?.show(title)
      })
    )

    void (async () => {
      try {
        // 阶段1.1：应用命令已迁移到 ApplicationCommandProvider
        await deps.loadRegistryCommands()
        await deps.enrichAliases()
      } catch {
        /* Registry 加载失败不阻塞 */
      }
    })()
    void deps.loadPluginCommands().then(() => deps.enrichAliases())
    void deps.loadMcpCommands().then(() => deps.enrichAliases())
    void deps.loadDynamicCommands().then(() => deps.enrichAliases())
    // 冷启动这一屏不能只依赖 launcher:shown：主进程的补发挂在 did-finish-load，
    // 那可能早于组件注册监听（Vue 还没挂载），事件就没人接了 → 空态整片空白。
    void deps.refreshSuggestions().then(() => {
      if (!deps.query.value.trim()) deps.resetToSuggestions()
    })
    void deps.refreshRecentUsage()
    void deps.loadFallbackConfig()
  }

  onUnmounted(() => {
    unsubscribers.forEach((fn) => fn())
    unsubscribers.length = 0
  })

  return { mount }
}
