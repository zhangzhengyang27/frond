<template>
  <div class="launcher" :class="{ compact: barOnlyMode }">
    <LauncherSearchBar
      ref="searchBarRef"
      v-model="query"
      v-model:clip-filter="clipFilter"
      :placeholder="searchPlaceholder"
      :show-back="!!firstPartyPage || pluginState.canGoBack === true"
      :plugin-open="pluginState.open"
      :plugin-name="pluginState.pluginName"
      :show-filter="firstPartyPage === 'clips'"
      :list-expanded="!pluginState.open && results.length > 0"
      :active-descendant-id="activeDescendantId"
      :compact="barOnlyMode"
      :arg-mode="argModeOn"
      :arg-title="argTarget?.title ?? ''"
      :arg-slots="argSlotsOf"
      :arg-values="argValues"
      :arg-index="argIndex"
      :arg-invalid="argInvalid"
      @arg-input="setArgValue"
      @arg-focus="(i: number) => (argIndex = i)"
      @arg-keydown="onArgSlotKeydown"
      @input="onInput"
      @keydown="onKeydown"
      @back="onEscape"
      @ai="askAIWithQuery"
    />

    <!-- I9 统一加载态：内联页慢路径期间顶部不确定进度条（Raycast isLoading 语义） -->
    <div v-if="busyCount > 0" class="launcher-busy">
      <div class="launcher-busy-bar"></div>
    </div>

    <!-- P-1.3 keep-open 指示：钉住后失焦不再隐藏，得让用户看得见当前是这个态 -->
    <div
      v-if="pinned"
      class="launcher-pinned-dot"
      data-testid="pinned-indicator"
      title="保持打开（⌘⇧K 取消）"
    ></div>

    <!-- 插件 showHud 轻提示（spec 3.3）：plugapi:hud → launcher:plugin-hud → 此处 1.5s 淡出 -->
    <PluginHud ref="pluginHud" />

    <!-- 结果级动作面板（M1.2 → I4 Raycast 化）：C3 第三刀抽成组件 -->
    <ActionPanel
      v-if="actionPanelEntry"
      v-model:action-index="actionIndex"
      v-model:filter="actionFilter"
      :title="actionPanelEntry.title"
      :actions="filteredPanelActions"
      @close="closeActionPanel"
    />

    <!-- 内联页与插件的声明式视图：由注册表挑「这一次渲染谁」（P-2④）。
         以前这里是 24 节 v-if/v-else-if 硬链——加页面时漏一节只是一片空白，类型管不到；
         现在少一条 def 就是编译错误。表见 composables/launcherPageViews.ts -->
    <component
      :is="activeView.component"
      v-if="activeView"
      :key="activeView.key"
      ref="pageRef"
      v-bind="activeView.props"
      v-on="activeView.on"
    />

    <ResultsPane
      v-else-if="!pluginState.open && !compactIdle && !argModeOn && results.length > 0"
      v-model:selected-index="selectedIndex"
      :groups="resultGroups"
      :detail="currentDetail"
      :detail-loading="detailLoading"
      :link-preview="linkPreview"
      :link-preview-loading="linkPreviewLoading"
      :icon-bg="iconBg"
      :favicon-of="faviconOf"
      :highlight-parts="highlightParts"
      @run="runEntry"
    />

    <EmptyState
      v-else-if="query && !pluginState.open"
      v-model:selected-index="fallbackSelectedIndex"
      :query="query"
      :commands="fallbackCommands"
      @run="runFallbackCommand"
    />

    <!-- 底部动作栏（B1 → V4 Raycast 化）：C3 第三刀抽成组件 -->
    <CapsuleFooter
      v-if="!firstPartyPage && !pluginState.open"
      :primary-label="primaryLabel"
      @shortcuts="showShortcuts = true"
      @run="runSelected"
      @actions="toggleActionPanel"
    />

    <!-- 快捷键速查面板（阶段5.3）；C3 第一刀抽成组件 -->
    <ShortcutsPanel :visible="showShortcuts" @close="showShortcuts = false" />

    <!-- B1 第二刀：划词动作选择（选中文本先停在这里，选完才发） -->
    <AIActionPanel
      :visible="selectionPanelOpen"
      :context="selectionContext"
      title="Quick AI"
      @close="closeSelectionPanel"
      @ask-ai="onSelectionAskAI"
    />
  </div>
</template>

<script setup lang="ts">
/**
 * Frond · 启动器胶囊窗（Raycast 式）
 *
 * 本组件是编排层：状态与领域逻辑拆在同目录 composables/
 * - useLauncherPages      内联页导航栈
 * - useSearchHistoryNav   ↑ 搜索历史导航
 * - useIdleWatcher        闲置 60s Pop to Root
 * - useCommandSources     命令源聚合（Registry/静态/插件/动态）+ 别名
 * - useUnifiedSearch      统一混合搜索（同步 + 异步增量）
 * - useActionPanel        结果级 ⌘K 动作面板
 * 模板中的内联页分发与结果列表保持内联（拆子组件见后续批次）。
 */
import { computed, onMounted, ref, nextTick, watch } from 'vue'
import LauncherSearchBar from './LauncherSearchBar.vue'
import type { CommandEntry } from '@shared/commands'
import { useDeepLinkLaunch } from './composables/useDeepLinkLaunch'
import { useLinkPreview, quicklinkUrlOf } from './composables/useLinkPreview'
import { useFallbackCommands } from './composables/useFallbackCommands'
import { normalizeWithMap, type ScoredEntry } from '@shared/search'
import {
  normalizePopToRootMode,
  type PopToRootMode
} from '@shared/popToRoot'
import { useUsageBoost } from '@renderer/composables/useUsageBoost'
import PluginHud from './components/PluginHud.vue'
import {
  digitToIndex,
  groupResultsForDisplay,
  parseEventFormValues,
  primaryActionLabel
} from './composables/launcherInteractions'
import {
  FIRST_PARTY_PAGE_TITLES,
  providePageTitle,
  useLauncherPages
} from './composables/useLauncherPages'
import { useLauncherBusy } from './composables/useLauncherBusy'
import { useMcpToolLaunch } from './composables/useMcpToolLaunch'
import { usePluginArgLaunch } from './composables/usePluginArgLaunch'
import { useQuicklinkArgLaunch } from './composables/useQuicklinkArgLaunch'
import { useAiLaunch } from './composables/useAiLaunch'
import { useEntryRunner } from './composables/useEntryRunner'
import { useLauncherSuggestions } from './composables/useLauncherSuggestions'
import { useLauncherIpc } from './composables/useLauncherIpc'
import { usePomodoroDigest } from './composables/usePomodoroDigest'
import { useCapsuleKeyboard } from './composables/useCapsuleKeyboard'
import { useCapsuleLifecycle } from './composables/useCapsuleLifecycle'
import { useFallbackRunner } from './composables/useFallbackRunner'
import { useQuicklinkForm } from './composables/useQuicklinkForm'
import type { AIContext } from '@shared/aiActions'
import ShortcutsPanel from './components/ShortcutsPanel.vue'
import CapsuleFooter from './components/CapsuleFooter.vue'
import EmptyState from './components/EmptyState.vue'
import ActionPanel from './components/ActionPanel.vue'
import ResultsPane from './components/ResultsPane.vue'
import AIActionPanel from './components/AIActionPanel.vue'
import { useArgSlots } from './composables/useArgSlots'
import type { KindFilter } from './pages/clipboardLogic'
import { useSearchHistoryNav } from './composables/useSearchHistoryNav'
import { useIdleWatcher } from './composables/useIdleWatcher'
import { useCommandSources } from './composables/useCommandSources'
import { pickPageView, type LauncherViewCtx } from './composables/launcherPageViews'
import { useUnifiedSearch } from './composables/useUnifiedSearch'
import { useActionPanel } from './composables/useActionPanel'
import { useCapsuleAppearance } from './composables/useCapsuleAppearance'
import { DetailToken, detailKind } from './composables/detailLogic'
import type { CommandDetail } from '@shared/commandRegistry'
import type { PluginListItem, PluginFormNode } from '@shared/plugin-protocol'

/** React 表单视图（#11 M2）：主进程归一后的表单（fields + submit 元数据） */
type PluginForm = Omit<PluginFormNode, '$t' | 'submitId'> & { submitId: string }

const query = ref('')
const selectedIndex = ref(0)
const fallbackSelectedIndex = ref(0)
/** 搜索输入区拆到子组件后，焦点由它自己管（P-1.6b 前置拆分） */
const searchBarRef = ref<InstanceType<typeof LauncherSearchBar> | null>(null)
const pluginHud = ref<InstanceType<typeof PluginHud> | null>(null)

/**
 * P-1.3 keep-open：主进程才是生效方（blur 判定在那边），这里只镜像状态给
 * 指示器与动作文案用，且以主进程返回的生效值为准，避免两边各说各话。
 */
const pinned = ref(false)
// misused-promises（批 2c）：配置对象要求 void 返回的回调，异步函数经 voidify 收口
const voidify =
  <A extends unknown[]>(fn: (...args: A) => unknown) =>
  (...args: A): void => {
    void fn(...args)
  }

async function togglePinned(): Promise<void> {
  const { pinned: effective } = await window.api.launcher.setPinned(!pinned.value)
  pinned.value = effective
}

/**
 * P-1.4：收藏的 CommandEntry.key（全类型，不再只限模块）。
 * 存储侧沿用 usage_favorites.module_id 列——它本就是自由字符串，只是过去只有模块 key 写得进、读得出。
 */
const favoriteKeys = ref<string[]>([])
async function refreshFavorites(): Promise<void> {
  favoriteKeys.value = await window.api.usage.getFavorites()
}
function toggleFavorite(key: string): void {
  void window.api.usage.toggleFavorite(key).then(() => refreshFavorites())
}

/** 阶段5.3：快捷键速查面板显示状态 */
const showShortcuts = ref(false)

/** 事件表单的编辑快照（P-3：SchedulePage「修改」进来的事件，eventform 据此预填并走更新） */
const editingEvent = ref<{ id: string; title: string; startMs: number; endMs: number } | null>(
  null
)

// B1 第二刀：划词后先选动作（解释/翻译/总结/改写），不默认直接发送
const selectionText = ref('')
const selectionPanelOpen = ref(false)
/** 划词上下文：Sprint 1 起交给统一的 AIActionPanel，不再只支持固定四动作 */
const selectionContext = computed<AIContext | null>(() => {
  const text = selectionText.value.trim()
  return text ? { kind: 'text', text } : null
})

/** 内联页导航栈（M5.2） */
const { pageStack, firstPartyPage, pageRef, pushPage, popPage, beginShowCycle, pushedSince } =
  useLauncherPages()

/** I7 面包屑：向 CapsulePage 提供当前页标题（底栏左侧返回按钮） */
providePageTitle(
  computed(() => (firstPartyPage.value ? FIRST_PARTY_PAGE_TITLES[firstPartyPage.value] : null))
)

/** I6 剪贴板类型筛选（状态提升到搜索栏下拉，v-model:filter 下发页面） */
const clipFilter = ref<KindFilter>('all')

/** I9 统一加载态：内联页慢路径忙碌计数 */
const { busyCount } = useLauncherBusy()

/** 当前打开的插件状态（打开时搜索框转为插件副输入框）。
 *  形状**取自 getPluginState 的契约推导类型**：这里曾另抄一份四行字面量，主进程补
 *  viewDepth / canGoBack 后本文件仍读 unknown——「返回键先退插件层」静默失效。
 *  抄一份就会漂一次，所以推出去；实现为源后契约缺字段会在这里直接报错。 */
type PluginSnapshot = NonNullable<Awaited<ReturnType<typeof window.api.launcher.getPluginState>>>
const pluginState = ref<PluginSnapshot>({
  open: false,
  pluginId: null,
  pluginName: null,
  subInputPlaceholder: null,
  declaredList: null,
  declaredForm: null,
  declaredLoading: false,
  declaredEmptyMessage: null,
  viewDepth: 0,
  canGoBack: false,
  headless: false,
  attached: false
})

/**
 * combobox 的当前项：读屏靠它念高亮行。没有结果、或插件占着输入框时
 * 不能留一个指向不存在元素的 id（aria-activedescendant 悬空比没有更糟）。
 */
const activeDescendantId = computed(() =>
  !pluginState.value.open && results.value.length > 0 && selectedIndex.value < results.value.length
    ? `launcher-opt-${selectedIndex.value}`
    : undefined
)

/** 声明式 List（M3.1）：插件提交的 items，胶囊原生渲染 */
const declaredList = ref<PluginListItem[] | null>(null)
/** P-2.6：插件列表的加载态 / 空态文案（随快照同步，只在列表为空时影响渲染） */
const declaredLoading = ref(false)
const declaredEmptyMessage = ref<string | null>(null)
/** React 表单视图（#11 M2）：插件提交的表单（与 declaredList 互斥） */
const pluginForm = ref<PluginForm | null>(null)

/** B1 · 搜索历史 ↑ 恢复 */
const {
  historyCache,
  historyNavActive,
  historyNavApplying,
  exitHistoryNav,
  enterHistoryNav,
  stepHistoryNav
} = useSearchHistoryNav(query)

/** 命令源聚合（Registry / 静态 / 插件 / 动态）+ 别名 + favicon */
const {
  registryCommands,
  loadRegistryCommands,
  loadDynamicCommands,
  loadPluginCommands,
  loadMcpCommands,
  loadPluginSearchItems,
  loadScriptCommands,
  enrichAliases,
  faviconOf,
  iconBg,
  entries
} = useCommandSources(undefined, () => rerunSearch())

/** 空态建议抽在 composables/useLauncherSuggestions.ts（C3 第三刀） */
const { suggestions, refreshSuggestions } = useLauncherSuggestions({
  entries,
  favoriteKeys,
  historyCache
})

/** 使用统计（排序自学习，维度 1）：频次 × 新近混合加权，与 ⌘K 面板共用 */
const { refresh: refreshRecentUsage, boost: usageBoost } = useUsageBoost()

/** P0-1 统一混合搜索 */
const { results, runUnifiedSearch, scheduleForQuery, resetToSuggestions } = useUnifiedSearch({
  entries: () => entries.value,
  favorites: favoriteKeys,
  usageBoost,
  suggestions
})

/** 当前选中项的详情（右侧 Detail 面板）；函数型 detail 在选中那一刻才异步取 */
const currentDetail = ref<CommandDetail | null>(null)
const detailLoading = ref(false)
const detailTokens = new DetailToken()

async function loadSelectedDetail(): Promise<void> {
  const item = results.value[selectedIndex.value]
  const cmd = item ? registryCommands.value.find((c) => c.id === item.entry.key) : undefined
  const detail = cmd?.detail
  const kind = detailKind(detail)
  const token = detailTokens.begin()
  if (kind !== 'async') {
    currentDetail.value = kind === 'static' ? (detail as CommandDetail) : null
    detailLoading.value = false
    return
  }
  detailLoading.value = true
  try {
    const got = await (detail as () => Promise<CommandDetail | null> | CommandDetail | null)()
    if (!detailTokens.isCurrent(token)) return // 用户已换行，旧响应作废
    currentDetail.value = got ?? null
  } catch {
    currentDetail.value = null
  } finally {
    if (detailTokens.isCurrent(token)) detailLoading.value = false
  }
}

watch([selectedIndex, results], () => void loadSelectedDetail())

/** B3 链接预览：只有选中项是用户自建的 http(s) quicklink 时才抓（含竞态守卫） */
const selectedLinkUrl = computed(() => quicklinkUrlOf(results.value[selectedIndex.value]))
const { linkPreview, linkPreviewLoading } = useLinkPreview(selectedLinkUrl)

const searchPlaceholder = computed(() => {
  if (firstPartyPage.value === 'focus') return '回车 开始 / 暂停专注'
  if (firstPartyPage.value === 'snippets') return '搜索片段…'
  if (firstPartyPage.value === 'schedule') return '浏览未来 7 天日程…'
  if (firstPartyPage.value === 'shots') return '按文件名或图内文字搜索截图…'
  if (firstPartyPage.value === 'clips') return '浏览剪贴板历史…'
  if (firstPartyPage.value === 'focusStats') return '专注统计速览'
  if (firstPartyPage.value === 'files') return '搜索文件名…'
  if (firstPartyPage.value === 'notes') return '搜索或新建笔记…'
  if (firstPartyPage.value === 'ai') return '输入问题，回车发送…'
  return pluginState.value.subInputPlaceholder ?? '搜索应用、命令、文件…'
})

/** 底部动作栏主动作提示（B1）：跟随当前选中项的回车语义（打开/复制/填入/执行） */
const primaryLabel = computed(() => {
  const item = results.value[selectedIndex.value]
  return primaryActionLabel(item?.entry.action.type)
})

/** 兜底命令（无结果时的「搜索网页」那几条）抽在 composables/useFallbackCommands.ts */
const { fallbackCommands, loadFallbackConfig } = useFallbackCommands(query)

/** 内联槽引擎抽在 composables/useArgSlots.ts（第五刀，2026-09-25）；必须先于三个发射段创建
 * ——它们的 enterArgSlots 依赖在这里。提交去向走 dispatchArgSlots（提升的函数声明，见文件后部） */
const {
  argTarget,
  argSlotsOf,
  argValues,
  argIndex,
  argInvalid,
  argModeOn,
  setArgValue,
  enterArgSlots,
  exitArgSlots,
  submitArgSlots,
  onArgSlotKeydown
} = useArgSlots({ query, searchBarRef, dispatch: dispatchArgSlots })

/** 参数化 Quicklink 的发射段抽在 composables/useQuicklinkArgLaunch.ts（第三刀，2026-09-25） */
const { qlArgTarget, qlArgFields, qlArgInitialMap, openQuicklinkArg, submitQuicklinkArg } =
  useQuicklinkArgLaunch({
    query,
    searchBarRef,
    pushPage,
    enterArgSlots,
    hideWindow
  })

/** 插件带参命令的发射段抽在 composables/usePluginArgLaunch.ts（第二刀，2026-09-25） */
const { pluginArgTarget, pluginArgFields, openPluginArg, openPluginWithArgs } = usePluginArgLaunch({
  query,
  searchBarRef,
  pushPage,
  popPage,
  enterArgSlots
})

/* ── MCP 工具进根搜索（P-4② 收尾）：发射段抽在 composables/useMcpToolLaunch.ts ──
 * 三条路共用一份参数清单（`action.args`，出自主进程的工具清单缓存）：
 * 0 个参数直接跑、≤2 格内联填、第 3 格起进表单。判定在 shared/argSlots，这里只管现场。 */
const {
  mcpArgTarget,
  mcpArgFields,
  mcpArgInitial,
  mcpCall,
  openMcpTool,
  runMcpToolEntry,
  submitMcpArg
} = useMcpToolLaunch({
  query,
  searchBarRef,
  pushPage,
  popPage,
  enterArgSlots
})

/**
 * 插件有没有接管胶囊的搜索区：挂了视图（含 headless 升级出来的可见视图）、
 * 提交了声明式列表 / 表单，或设了副输入框。只有接管了才动得起搜索框里的词。
 */
function tookSearchBox(state: {
  open?: boolean
  attached?: boolean
  declaredList?: unknown
  declaredForm?: unknown
  subInputPlaceholder?: string | null
}): boolean {
  if (!state.open) return false
  return (
    state.attached === true ||
    !!state.declaredList ||
    !!state.declaredForm ||
    !!state.subInputPlaceholder
  )
}

/** 槽态提交的去向分发（引擎通过它交还宿主；函数声明提升，引擎创建时可引用）。
 * 三种去向各由对应发射 composable 承接：先落 target 再走提交出口。 */
function dispatchArgSlots(target: CommandEntry, values: Record<string, string>): void {
  const kind = target.action.type
  if (kind === 'plugin') {
    pluginArgTarget.value = target
    openPluginWithArgs(values)
  } else if (kind === 'mcpTool') {
    runMcpToolEntry(target, values)
  } else {
    qlArgTarget.value = target
    submitQuicklinkArg(values)
  }
}

/** 推送到了就按当前查询再跑一遍（空查询走建议列表）——两条插件推送共用 */
function rerunSearch(): void {
  const q = query.value.trim()
  if (q) void runUnifiedSearch(q)
  else resetToSuggestions()
}

/** Pop to Root：清 query / 页栈 / 面板与历史导航态，恢复建议列表（Raycast 行为） */
function popToRoot(): void {
  exitHistoryNav()
  showShortcuts.value = false
  actionPanelEntry.value = null
  qlArgTarget.value = null
  argTarget.value = null
  argValues.value = []
  argIndex.value = 0
  argInvalid.value = []
  pluginArgTarget.value = null
  if (pluginState.value.open) void window.api.launcher.closePlugin()
  query.value = ''
  selectedIndex.value = 0
  fallbackSelectedIndex.value = 0
  pageStack.value = []
  resetToSuggestions()
}

/** B1 · Pop to Root 闲置计时（键入/点击/鼠标移动/滚轮重置；窗口隐藏暂停） */
/** Pop to Root 三态（V4 P0-3）：唤起是否回到根搜索（管理页可配） */
const popToRootMode = ref<PopToRootMode>('immediately')
/** 上次隐藏时间戳（afterInterval 模式的 30s 保留窗口判定用） */
let lastHiddenAt: number | null = null

async function loadPopToRootMode(): Promise<void> {
  try {
    popToRootMode.value = normalizePopToRootMode(await window.api.preferences.getPopToRootMode())
  } catch {
    /* 读取失败按缺省 immediately 处理 */
  }
}

const { noteActivity, onVisibilityChangeForIdle, onWindowMouseMove } = useIdleWatcher(() => {
  // manually 模式：空内自动回根也一并抑制（对标 Raycast「Manually」语义）
  if (popToRootMode.value !== 'manually') popToRoot()
})

/** AI 接线段抽在 composables/useAiLaunch.ts（第四刀，2026-09-25）；aiReady 必须先于 useActionPanel 声明 */
const { aiReady, refreshAiReady, askAIWithText, askAIWithQuery, askAIAbout } = useAiLaunch({
  pageRef,
  pushPage,
  query,
  searchBarRef
})

/** C3 第二刀：执行接线抽在 composables/useEntryRunner.ts；必须先于 useActionPanel */
const { buildPomodoroDigest } = usePomodoroDigest()

const { runEntry } = useEntryRunner({
  query,
  pageStack,
  searchBarRef,
  pageRef,
  argTarget,
  pluginArgTarget,
  editingEvent,
  hideWindow,
  exitArgSlots,
  pushPage,
  buildPomodoroDigest,
  openQuicklinkArg,
  openPluginArg,
  openMcpTool
})

/** B4 命令级深链的执行段抽在 composables/useDeepLinkLaunch.ts（体量棘轮 + 可单测） */
const { runDeepLink } = useDeepLinkLaunch({
  entries,
  loadAllSources: () =>
    Promise.all([
      loadRegistryCommands(),
      loadPluginCommands(),
      loadMcpCommands(),
      loadDynamicCommands()
    ]),
  exitArgSlots,
  enterArgSlots,
  setArgValue,
  submitArgSlots,
  argValues,
  runEntry
})

/** ⌘K 动作面板 */
const { actionPanelEntry, actionIndex, panelActions, actionsFor, toggleActionPanel } =
  useActionPanel({
    results,
    selectedIndex,
    runEntry,
    hideWindow,
    pinned,
    togglePinned: voidify(togglePinned),
    favorites: favoriteKeys,
    toggleFavorite,
    aiReady,
    askAI: askAIAbout
  })

/** I4 动作面板过滤：底部过滤框词 → 过滤动作列表（Raycast ActionPanel 底部搜索语义） */
const actionFilter = ref('')
const filteredPanelActions = computed(() => {
  const kw = actionFilter.value.trim().toLowerCase()
  if (!kw) return panelActions.value
  return panelActions.value.filter((a) => a.label.toLowerCase().includes(kw))
})
watch(actionFilter, () => {
  actionIndex.value = 0
})
// 面板打开时清空过滤（Raycast 行为：呼出即可键入过滤；聚焦在 ActionPanel 挂载时做）
watch(actionPanelEntry, () => {
  actionFilter.value = ''
})

function closeActionPanel(): void {
  actionPanelEntry.value = null
  searchBarRef.value?.focus()
}

/** Raycast 式分区（V5）：根态「建议」；查询态拆「结果/文件」。纯函数见 launcherInteractions。 */
const resultGroups = computed(() =>
  groupResultsForDisplay(results.value, Boolean(query.value.trim()))
)

/** 数字直达 + Pop to Root 活动监听共用的 window 级 keydown */
function onWindowKeydown(e: KeyboardEvent): void {
  noteActivity()
  handleDigitShortcut(e)
}

/** 数字直达：裸数字键执行根列表第 N 条（0 = 第 10 条）。
 * 仅根列表态生效；输入框聚焦时不拦截（数字仍作为搜索词输入）。 */
function handleDigitShortcut(e: KeyboardEvent): void {
  if (e.metaKey || e.ctrlKey || e.altKey) return
  const index = digitToIndex(e.key)
  if (index === null) return
  if (firstPartyPage.value || pluginState.value.open) return
  if (actionPanelEntry.value || showShortcuts.value || selectionPanelOpen.value) return
  // 槽态里数字是**参数内容**，不是「执行第 N 条」：那会儿根列表整个藏着，
  // 而下面那句焦点比对靠的是搜索输入框——槽态下它没渲染，比出 null 永不相等
  if (argTarget.value) return
  if (document.activeElement === searchBarRef.value?.element()) return
  if (historyNavActive.value) return
  const item = results.value[index]
  if (!item) return
  e.preventDefault()
  selectedIndex.value = index
  void runEntry(item.entry)
}

/** 兜底命令执行抽在 composables/useFallbackRunner.ts（C3 第三刀） */
const { runFallbackCommand } = useFallbackRunner({ pushPage, query, pageRef, hideWindow })

// 输入变化：选中复位 + debounce 触发统一搜索；
// 用户键入（非历史导航回填）即退出历史导航（B1 ↑ 恢复搜索历史）
watch(query, (q) => {
  if (!historyNavApplying.value && historyNavActive.value) exitHistoryNav()
  selectedIndex.value = 0
  fallbackSelectedIndex.value = 0
  actionPanelEntry.value = null
  scheduleForQuery(q)
})

function moveSelection(delta: number): void {
  if (results.value.length === 0) return
  const next = (selectedIndex.value + delta + results.value.length) % results.value.length
  selectedIndex.value = next
  scrollSelectedIntoView(next)
}

function scrollSelectedIntoView(index: number): void {
  void nextTick(() => {
    // 分组渲染后 DOM 序 ≠ results 扁平序（文件分区会把靠后的文件行挪到组尾），
    // 用 data-index 精确定位，不依赖 DOM 顺序
    document
      .querySelector(`.launcher-result[data-index="${index}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  })
}

/** 主标题高亮区间换算回原文下标 */
function highlightParts(item: ScoredEntry): { before: string; hit: string; after: string } | null {
  if (!item.highlight) return null
  const { map } = normalizeWithMap(item.entry.title)
  const start = map[item.highlight.start] ?? 0
  const end = (map[item.highlight.end] ?? start) + 1
  const title = item.entry.title
  return {
    before: title.slice(0, start),
    hit: title.slice(start, end),
    after: title.slice(end)
  }
}

async function runSelected(): Promise<void> {
  // 插件打开期间搜索框是插件的副输入框，Enter 不执行本地结果
  if (pluginState.value.open) return
  const item = results.value[selectedIndex.value]
  if (item) await runEntry(item.entry)
}

/** 生命周期小动作抽在 composables/useCapsuleLifecycle.ts（C3 第三刀） */
const { onEscape, onInput, onSnippetCopied } = useCapsuleLifecycle({
  argTarget,
  exitArgSlots,
  pluginState,
  firstPartyPage,
  popPage,
  searchBarRef,
  hideWindow,
  noteActivity,
  query
})

/** 键盘分发抽在 composables/useCapsuleKeyboard.ts（C3 第三刀） */
const { onKeydown } = useCapsuleKeyboard({
  actionPanelEntry,
  actionIndex,
  filteredPanelActions,
  searchBarRef,
  firstPartyPage,
  pageRef,
  onEscape,
  pluginState,
  declaredList,
  results,
  selectedIndex,
  actionsFor,
  runEntry,
  askAIWithQuery,
  showShortcuts,
  query,
  historyNavActive,
  enterHistoryNav,
  stepHistoryNav,
  fallbackCommands,
  fallbackSelectedIndex,
  runFallbackCommand,
  moveSelection,
  runSelected
})

/** React 表单提交（#11 M2）：值回传插件 onSubmit；胶囊保持可见（插件可再 renderView） */
async function submitPluginForm(values: Record<string, string | boolean>): Promise<void> {
  const form = pluginForm.value
  if (!form) return
  await window.api.launcher.pluginFormSubmit(values)
  pluginForm.value = null
}

function closePluginForm(): void {
  pluginForm.value = null
  void window.api.launcher.closePlugin()
}

/** SchedulePage「修改」：快照进编辑态并压入 eventform（props 侧据它切换预填与按钮文案） */
function editScheduleEvent(item: unknown): void {
  const it = item as { id?: string; title: string; startMs: number; endMs: number } | null
  if (!it?.id) return
  editingEvent.value = { id: it.id, title: it.title, startMs: it.startMs, endMs: it.endMs }
  pushPage('eventform')
}

/** Quicklink 表单提交抽在 composables/useQuicklinkForm.ts（C3 第三刀） */
const { saveQuicklinkForm } = useQuicklinkForm({ loadDynamicCommands, popPage, query })

/** 事件表单提交：编辑态走 updateEvent，创建态走 createEvent（主进程失败时弹系统通知） */
async function submitEventForm(values: Record<string, string | boolean>): Promise<void> {
  const parsed = parseEventFormValues(values)
  if (!parsed) return // 留在表单
  const snapshot = editingEvent.value
  const result = snapshot
    ? await window.api.calendar.updateEvent({ id: snapshot.id, ...parsed })
    : await window.api.calendar.createEvent(parsed)
  // 快照只在成功后清：失败时提前清会让 eventform 的 props 经响应式重算成创建态，
  // 表单重置、重试提交就变成对同一事件重复创建（审查 Important #1）
  if (result.ok) {
    editingEvent.value = null
    popToRoot()
  }
}

/**
 * 注册表能看到的胶囊现场（P-2④）。
 * 一律 getter/action：状态还归本组件，注册表只是「看着这份现场决定渲染谁」。
 */
const viewCtx: LauncherViewCtx = {
  query: () => query.value,
  clipFilter: () => clipFilter.value,
  setClipFilter: (v) => {
    clipFilter.value = v
  },
  hideWindow,
  popPage,
  onSnippetCopied,
  askAIWithText,
  // P-3：事件表单（创建/编辑共用 submit；编辑快照见 editingEvent）
  submitEventForm: voidify(submitEventForm),
  editingEvent: () => editingEvent.value,
  editScheduleEvent: (item) => editScheduleEvent(item),
  clearEditingEvent: () => {
    editingEvent.value = null
  },
  saveQuicklinkForm: voidify(saveQuicklinkForm),
  // 注意两个同名接口：viewCtx 这条是 qlarg 表单的**提交**（FormValues）；「打开表单页」
  // 的入口（CommandEntry）在 executeCommand 依赖对象那边，两者曾经共用一个函数名
  openQuicklinkArg: submitQuicklinkArg,
  openPluginWithArgs,
  submitMcpArg,
  qlArgFields: () => qlArgFields.value,
  qlArgInitial: () => qlArgInitialMap.value,
  pluginArgFields: () => pluginArgFields.value,
  mcpArgFields: () => mcpArgFields.value,
  mcpArgInitial: () => mcpArgInitial.value,
  qlArgTarget: () => qlArgTarget.value,
  pluginArgTarget: () => pluginArgTarget.value,
  mcpArgTarget: () => mcpArgTarget.value,
  mcpCall: () => mcpCall.value,
  pluginForm: () => pluginForm.value,
  pluginList: () => declaredList.value,
  pluginId: () => pluginState.value.pluginId ?? '',
  pluginListLoading: () => declaredLoading.value,
  pluginListEmptyMessage: () => declaredEmptyMessage.value,
  submitPluginForm: voidify(submitPluginForm),
  closePluginForm
}

/** 这一次渲染哪个内联页（栈顶优先，栈空才轮到插件的声明式视图） */
const activeView = computed(() => pickPageView(firstPartyPage.value, viewCtx))

/** 键盘集中分发：ESC 三段式归胶囊；内联页打开时其余按键先交给页面；否则走根列表 */
// AI 的三个发送入口（askAIWithText/WithQuery/About）与 refreshAiReady 已抽至 useAiLaunch；
// 挂载补读一次配置态，另在面板打开后补读（补读对本次列表不生效，影响下一次打开）
void refreshAiReady()
watch(actionPanelEntry, (entry) => {
  if (entry) void refreshAiReady()
})

function hideWindow(): void {
  // Pop to Root 三态：immediately（缺省）隐藏即清栈；其余模式保留现场，
  // 唤起时按 shouldPopToRootOnShow 决定是否清（30s 间隔 / 手动）
  if (popToRootMode.value === 'immediately') {
    exitHistoryNav()
    query.value = ''
    selectedIndex.value = 0
    pageStack.value = []
    actionPanelEntry.value = null
    qlArgTarget.value = null
    argTarget.value = null
    argValues.value = []
    argIndex.value = 0
    argInvalid.value = []
    pluginArgTarget.value = null
  } else {
    lastHiddenAt = Date.now()
  }
  void window.api.launcher.hide()
}

/* ── 紧凑模式（P-6⑤）：空查询时整窗收成一条栏 ──
 * 默认关：开着它空态那一屏（下一个会议、固定建议、最近搜索）就不显示了，
 * 那是另一格 Raycast 对齐拍板过的东西，不能被这个开关悄悄推翻，所以做成可选项。 */
const { compactModePref, start: startCapsuleAppearance } = useCapsuleAppearance({
  barOnly: () => barOnlyMode.value,
  barHeight: () =>
    (searchBarRef.value as unknown as { barHeight(): number } | null)?.barHeight() ?? 0
})
const compactIdle = computed(
  () =>
    compactModePref.value &&
    !query.value.trim() &&
    !pluginState.value.open &&
    !firstPartyPage.value &&
    !actionPanelEntry.value &&
    !showShortcuts.value
)

/** 只占一条栏的高度：紧凑模式的空态，或正在搜索框里填参数（P-1.6b）。
 *  槽态必须收——不搜的话整窗是 64px 栏 + 456px 空白，正是紧凑模式要治的那个症状。 */
const barOnlyMode = computed(() => compactIdle.value || argModeOn.value)

/** B1 · 划词动作面板关闭：清空文本，避免下一次打开沿用旧内容 */
function closeSelectionPanel(): void {
  selectionPanelOpen.value = false
  selectionText.value = ''
}

/** Quick Actions 的「继续问 AI」：把结果交给现有 AI 页，不另开一套对话 */
function onSelectionAskAI(text: string): void {
  closeSelectionPanel()
  if (text.trim()) askAIWithText(text)
}

/** 主进程接线抽在 composables/useLauncherIpc.ts（C3 第三刀） */
const { mount: mountLauncherIpc } = useLauncherIpc({
  startCapsuleAppearance,
  selectionText,
  selectionPanelOpen,
  searchBarRef,
  noteActivity,
  pluginState,
  firstPartyPage,
  popPage,
  showShortcuts,
  onWindowKeydown,
  onWindowMouseMove,
  onVisibilityChangeForIdle,
  resetToSuggestions,
  loadRegistryCommands,
  loadPopToRootMode,
  beginShowCycle,
  pushedSince,
  popToRootMode,
  getLastHiddenAt: () => lastHiddenAt,
  setLastHiddenAt: (v) => {
    lastHiddenAt = v
  },
  query,
  selectedIndex,
  pageStack,
  actionPanelEntry,
  exitHistoryNav,
  exitArgSlots,
  loadPluginCommands,
  loadMcpCommands,
  loadPluginSearchItems,
  loadScriptCommands,
  loadFallbackConfig,
  refreshSuggestions,
  refreshRecentUsage,
  enrichAliases,
  loadDynamicCommands,
  rerunSearch,
  pushPage,
  openMcpTool,
  runDeepLink: (payload) => {
    // 订阅回调按 void 语义接线：异步执行结果（是否命中命令）对 IPC 层没有回报对象
    void runDeepLink(payload)
  },
  declaredList,
  declaredLoading,
  declaredEmptyMessage,
  pluginForm,
  tookSearchBox,
  pluginHud
})
onMounted(mountLauncherIpc)
</script>

<style scoped>
.launcher {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  border-radius: var(--launcher-radius);
  overflow: hidden;
  border: 1px solid var(--launcher-border);
  /* 玻璃档（P-6）：变量没设时兜底回原 token，默认档下计算值与改动前一致 */
  background: var(--frond-capsule-bg, var(--launcher-bg));
  backdrop-filter: var(--frond-capsule-blur, var(--launcher-blur));
  -webkit-backdrop-filter: var(--frond-capsule-blur, var(--launcher-blur));
  box-shadow: var(--launcher-shadow);
  box-sizing: border-box;
  position: relative;
}

/* 搜索输入区已拆到 LauncherSearchBar.vue（P-1.6b 前置），样式跟着模板走了 */
.launcher-busy {
  position: absolute;
  top: var(--launcher-search-height);
  left: 0;
  right: 0;
  height: 2px;
  overflow: hidden;
  z-index: 25;
  pointer-events: none;
}

/* keep-open 指示点：贴窗口右上角（fixed 不依赖祖先定位，胶囊窗本身就是视口） */
.launcher-pinned-dot {
  position: fixed;
  top: 8px;
  right: 8px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--launcher-accent);
  z-index: 30;
  pointer-events: none;
}

.launcher-busy-bar {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 30%;
  border-radius: 2px;
  background: var(--launcher-accent);
  animation: launcher-busy-slide 1.1s ease-in-out infinite;
}

@keyframes launcher-busy-slide {
  0% {
    left: -30%;
  }
  100% {
    left: 100%;
  }
}

/* ── 动作面板（I4：Raycast 化——右锚定浮层 ~460px、动作行图标+键帽、底部过滤框）── */
/* ── 结果列表 + 详情面板（List-Detail） ── */
</style>
