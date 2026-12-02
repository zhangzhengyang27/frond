/**
 * Frond · 胶囊生命周期小动作（C3 第三刀，2026-12-02 自 LauncherApp.vue 抽出）
 *
 * ESC 的返回优先级（槽态 → 插件层 → 内联页 → 关窗）和输入框转发是启动器
 * 最容易被改坏的两个人机边界，单独放一处，改之前先看这里。
 */
import type { Ref } from 'vue'

export interface CapsuleLifecycleDeps {
  argTarget: Ref<unknown>
  exitArgSlots: () => void
  pluginState: Ref<{ open: boolean; canGoBack?: boolean }>
  firstPartyPage: Ref<unknown>
  popPage: () => void
  searchBarRef: Ref<{ focus: () => void } | null>
  hideWindow: () => void
  noteActivity: () => void
  query: Ref<string>
}

export function useCapsuleLifecycle(deps: CapsuleLifecycleDeps) {
  /** ESC：关插件 → 内联页逐级返回（M5.2 导航栈）→ 隐藏窗口 */
  function onEscape(): void {
    // 槽态优先：Esc 先退出参数模式回到搜索，不是直接关窗
    if (deps.argTarget.value) {
      deps.exitArgSlots()
      return
    }
    if (deps.pluginState.value.open) {
      // 插件自己压的层先退它（P-2④ 第二半）。顺序反了的后果很具体：用户在插件里
      // 按一次返回，整个插件被弹掉 —— 而他要的只是从详情页回到列表。
      if (deps.pluginState.value.canGoBack) void window.api.launcher.popPluginView()
      else void window.api.launcher.closePlugin()
    } else if (deps.firstPartyPage.value) {
      deps.popPage()
      deps.searchBarRef.value?.focus()
    } else {
      deps.hideWindow()
    }
  }

  /** 搜索框输入：插件打开时转发 SubInputChange；键入重置 Pop to Root 计时（IME 兜底） */
  function onInput(): void {
    deps.noteActivity()
    if (deps.pluginState.value.open) {
      window.api.launcher.input(deps.query.value)
    }
  }

  /** 片段复制完成 → 反馈后收起胶囊（Raycast 的 copy-then-close） */
  function onSnippetCopied(title: string): void {
    if (!title) return
    deps.hideWindow()
  }

  return { onEscape, onInput, onSnippetCopied }
}
