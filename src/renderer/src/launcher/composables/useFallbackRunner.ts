/**
 * Frond · 兜底命令执行（C3 第三刀，2026-12-02 自 LauncherApp.vue 抽出）
 *
 * 搜索无结果时给出的建议不是装饰：firstParty/searchFiles 要带着当前查询进入目标页，
 * openUrl/copyText 要执行后立即收窗。抽出来便于单独覆盖这四条分支。
 */
import { nextTick, type Ref } from 'vue'
import type { FirstPartyPage } from '@shared/commands'
import type { FallbackCommand } from '@shared/fallbackCommands'

export interface FallbackRunnerDeps {
  pushPage: (page: FirstPartyPage) => void
  query: Ref<string>
  pageRef: Ref<unknown>
  hideWindow: () => void
}

export function useFallbackRunner(deps: FallbackRunnerDeps) {
  /** 执行兜底命令 */
  function runFallbackCommand(cmd: FallbackCommand): void {
    const action = cmd.action
    if (action.type === 'firstParty') {
      deps.pushPage(action.page as FirstPartyPage)
      if (action.query) {
        if (action.page === 'ai') {
          // Quick AI 兜底：把当前搜索词交给 AI 页自动发送（一次直达）
          deps.query.value = ''
          void nextTick(() => {
            const page = deps.pageRef.value as { queueInitial?: (text: string) => void } | null
            page?.queueInitial?.(action.query as string)
          })
        } else {
          deps.query.value = action.query
        }
      }
    } else if (action.type === 'searchFiles') {
      deps.pushPage('files')
      deps.query.value = action.query
    } else if (action.type === 'openUrl') {
      void window.api.system.openExternal(action.url)
      deps.hideWindow()
    } else if (action.type === 'copyText') {
      navigator.clipboard.writeText(action.text).catch(() => {})
      deps.hideWindow()
    }
  }

  return { runFallbackCommand }
}
