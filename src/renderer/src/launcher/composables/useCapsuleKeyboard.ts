/**
 * Frond · 胶囊键盘分发（C3 第三刀，2026-12-02 自 LauncherApp.vue 抽出）
 *
 * 键盘是启动器的主交互面：IME 组合态、内联页、插件列表、动作面板、历史导航、
 * 兜底命令、修饰键二级动作全在这一条链上。抽出来是为了让「按键优先级」有一处
 * 可读的真相，而不是继续埋在 2000 行的 SFC 里。
 */
import type { Ref } from 'vue'
import type { CommandEntry } from '@shared/commands'
import type { ScoredEntry } from '@shared/search'
import type { FallbackCommand } from '@shared/fallbackCommands'
import type { PanelAction } from './useActionPanel'
import { isReservedCombo, resolveModifierAction } from './modifierKeys'

/** 内联页暴露的按键入口（pageRef 的结构化子集） */
export interface KeyHandlingPage {
  handleKey?: (e: KeyboardEvent) => boolean
}

export interface CapsuleKeyboardDeps {
  actionPanelEntry: Ref<CommandEntry | null>
  actionIndex: Ref<number>
  filteredPanelActions: Ref<PanelAction[]>
  searchBarRef: Ref<{ focus: () => void } | null>
  firstPartyPage: Ref<unknown>
  pageRef: Ref<KeyHandlingPage | null>
  onEscape: () => void
  pluginState: Ref<{ open: boolean }>
  declaredList: Ref<unknown>
  results: Ref<ScoredEntry[]>
  selectedIndex: Ref<number>
  actionsFor: (entry: CommandEntry | null) => PanelAction[]
  runEntry: (entry: CommandEntry) => Promise<void>
  askAIWithQuery: () => void
  showShortcuts: Ref<boolean>
  query: Ref<string>
  historyNavActive: Ref<boolean>
  enterHistoryNav: () => boolean
  stepHistoryNav: (dir: 'up' | 'down') => void
  fallbackCommands: Ref<FallbackCommand[]>
  fallbackSelectedIndex: Ref<number>
  runFallbackCommand: (cmd: FallbackCommand) => void
  moveSelection: (delta: number) => void
  runSelected: () => Promise<void>
}

export function useCapsuleKeyboard(deps: CapsuleKeyboardDeps) {
  function onKeydown(e: KeyboardEvent): void {
    // IME 组合态（中文输入法选拼音）：↑↓/Tab/Esc 是输入法自身的按键语义，
    // 全部放行——否则 ↑ 选候选词会触发历史导航回填、打断组合（中文用户高频路径）
    if (e.isComposing || e.keyCode === 229) return
    if (e.key === 'Escape') {
      e.preventDefault()
      // 动作面板打开时 ESC 只关面板
      if (deps.actionPanelEntry.value) {
        deps.actionPanelEntry.value = null
        deps.searchBarRef.value?.focus()
        return
      }
      // 内联页先处理自己的 ESC 语义（如插件中心的「取消卸载确认」），
      // 不消费才落到 popPage——否则页内确认态永远收不到 ESC
      if (deps.firstPartyPage.value && deps.pageRef.value?.handleKey?.(e)) {
        return
      }
      deps.onEscape()
      return
    }
    if (deps.firstPartyPage.value) {
      if (deps.pageRef.value?.handleKey?.(e)) {
        e.preventDefault()
        e.stopPropagation()
      }
      return
    }
    // 插件已打开（传统模式，未提交 declaredList）：插件视图覆盖根结果列表，
    // 按键不应再作用于被遮挡的列表（否则 ⌘K/↑↓ 移动的是看不见的选中项）
    if (deps.pluginState.value.open && !deps.declaredList.value) {
      // 仅保留 ESC 的归胶囊职责（上方已处理）；其余按键交给插件副输入框
      return
    }
    // 声明式插件列表（M3.1）：↑↓/Enter/⌘数字 交给原生渲染的列表；
    // 字符输入不拦截，继续作为插件副输入框
    if (deps.pluginState.value.open && deps.declaredList.value) {
      if (deps.pageRef.value?.handleKey?.(e)) {
        e.preventDefault()
        e.stopPropagation()
      }
      return
    }
    // P-1.2：修饰键二级动作直触（⌘⌫ 在 Finder 中显示 / ⌘⇧C 复制路径 / ⌘⇧V 粘贴回前台）。
    // 取「当前高亮条目」的动作集而非面板状态——面板没打开也要能按；键位由 PanelAction.key
    // 声明，命中判定在 modifierKeys.ts（纯函数，可单测）
    const modifierTarget = deps.results.value[deps.selectedIndex.value]?.entry ?? null
    const modifierHit = resolveModifierAction(deps.actionsFor(modifierTarget), e)
    if (modifierHit) {
      e.preventDefault()
      e.stopPropagation()
      modifierHit.run()
      return
    }
    if (isReservedCombo(e)) {
      // 当前行没有这个动作，但组合已被占用：吞掉，别让它清掉查询词
      e.preventDefault()
    }
    // ⌘K：对选中结果呼出动作面板（M1.2）
    if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
      e.preventDefault()
      const item = deps.results.value[deps.selectedIndex.value]
      if (item) {
        deps.actionPanelEntry.value = item.entry
        deps.actionIndex.value = 0
      }
      return
    }
    // 阶段5.2：⌘1-9 快捷执行对应位置的结果（Raycast 风格）
    if (e.metaKey && /^[1-9]$/.test(e.key)) {
      const index = parseInt(e.key) - 1
      const item = deps.results.value[index]
      if (item) {
        e.preventDefault()
        deps.selectedIndex.value = index
        void deps.runEntry(item.entry)
      }
      return
    }
    // B1 · Tab Quick AI：输入框聚焦（本 handler 绑定于输入框）且非插件态、
    // 非速查面板态时，Tab 进入 AI 页并自动发送当前 query（复用兜底「询问 AI」
    // 的 queueInitial 排队）。速查面板打开时不拦截——否则 overlay 叠 AI 页成脏状态
    if (
      e.key === 'Tab' &&
      !e.metaKey &&
      !e.ctrlKey &&
      !e.altKey &&
      !deps.pluginState.value.open &&
      !deps.firstPartyPage.value &&
      !deps.actionPanelEntry.value &&
      !deps.showShortcuts.value
    ) {
      e.preventDefault()
      deps.askAIWithQuery()
      return
    }
    if (deps.actionPanelEntry.value) {
      const actions = deps.filteredPanelActions.value
      if (actions.length === 0) return
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        deps.actionIndex.value = Math.min(deps.actionIndex.value + 1, actions.length - 1)
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        deps.actionIndex.value = Math.max(deps.actionIndex.value - 1, 0)
        return
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        actions[deps.actionIndex.value]?.run()
        return
      }
      return
    }
    // B1 · 搜索历史 ↑ 恢复：空查询按 ↑ 回填最近搜索词；激活后 ↑/↓ 循环导航。
    // 仅根列表态生效（插件/内联页/动作面板已在上方分支 return 或被排除）。
    // 无历史时不消费 ↑，保持原有「绕到列表末项」行为
    if (
      !deps.pluginState.value.open &&
      !deps.firstPartyPage.value &&
      !deps.actionPanelEntry.value
    ) {
      if (e.key === 'ArrowUp' && !deps.query.value.trim() && !deps.historyNavActive.value) {
        if (deps.enterHistoryNav()) {
          e.preventDefault()
          return
        }
        // fallthrough：历史为空，交给下方通用 ↑ 导航
      } else if (
        deps.historyNavActive.value &&
        (e.key === 'ArrowUp' || e.key === 'ArrowDown')
      ) {
        e.preventDefault()
        deps.stepHistoryNav(e.key === 'ArrowUp' ? 'up' : 'down')
        return
      }
    }
    // Fallback Commands：搜索无结果时用 ↑↓ 导航兜底命令，Enter 执行
    const showFallback =
      deps.query.value.trim() &&
      deps.results.value.length === 0 &&
      !deps.pluginState.value.open &&
      !deps.firstPartyPage.value
    if (showFallback && deps.fallbackCommands.value.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        deps.fallbackSelectedIndex.value = Math.min(
          deps.fallbackSelectedIndex.value + 1,
          deps.fallbackCommands.value.length - 1
        )
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        deps.fallbackSelectedIndex.value = Math.max(deps.fallbackSelectedIndex.value - 1, 0)
        return
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        const cmd = deps.fallbackCommands.value[deps.fallbackSelectedIndex.value]
        if (cmd) deps.runFallbackCommand(cmd)
        return
      }
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      deps.moveSelection(1)
      return
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      deps.moveSelection(-1)
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      void deps.runSelected()
      return
    }
    // 阶段5.3：? 键显示快捷键速查面板
    if (e.key === '?' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault()
      deps.showShortcuts.value = !deps.showShortcuts.value
      return
    }
  }

  return { onKeydown }
}
