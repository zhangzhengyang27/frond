/**
 * Frond · 命令执行接线（C3 第二刀，2026-12-02 自 LauncherApp.vue 抽出）
 *
 * `runEntry` 只做三件事：把「最近搜索词」填回输入框、记一条搜索历史、
 * 然后按 action 交给统一的 commandRunner。真正会碰窗口/路由/插件的副作用
 * 全在 `executeCommand` 里，这里只负责胶囊侧的收尾（页栈、槽态、AI 预设）。
 *
 * 抽出来的动机不是行数本身，是让「执行一条结果」能脱离 2000 行组件被单测。
 */
import { nextTick, type Ref } from 'vue'
import type { CommandEntry, FirstPartyPage } from '@shared/commands'
import { executeCommand, type CommandRunOptions } from '@renderer/utils/commandRunner'

export interface EditingEventSnapshot {
  id: string
  title: string
  startMs: number
  endMs: number
}

export interface EntryRunnerDeps {
  query: Ref<string>
  pageStack: Ref<FirstPartyPage[]>
  searchBarRef: Ref<{ focus: () => void } | null>
  pageRef: Ref<unknown>
  argTarget: Ref<CommandEntry | null>
  pluginArgTarget: Ref<CommandEntry | null>
  editingEvent: Ref<EditingEventSnapshot | null>
  hideWindow: () => void
  exitArgSlots: () => void
  pushPage: (page: FirstPartyPage) => void
  buildPomodoroDigest: () => Promise<string | null>
  openQuicklinkArg: NonNullable<CommandRunOptions['openQuicklinkArg']>
  openPluginArg: NonNullable<CommandRunOptions['openPluginArg']>
  openMcpTool: NonNullable<CommandRunOptions['openMcpTool']>
}

export function useEntryRunner(deps: EntryRunnerDeps) {
  async function runEntry(entry: CommandEntry): Promise<void> {
    // P2-9：最近搜索词 → 填入搜索框，不执行命令
    if (entry.action.type === 'searchQuery') {
      deps.query.value = (entry.action as { query: string }).query
      deps.searchBarRef.value?.focus()
      return
    }
    // 记录搜索历史（P2-9）：执行命令时把当前查询词记入历史
    if (deps.query.value.trim()) {
      void window.api.searchHistory.add(deps.query.value.trim()).catch(() => {})
    }
    await executeCommand(entry, {
      inMainWindow: false,
      close: deps.hideWindow,
      openFirstParty: (page) => {
        deps.exitArgSlots() // 内联页覆盖根列表：槽态与它互斥，留着 chip 就是挡住页面的一条填空栏
        // 命令入口打开 eventform = 创建意图：清掉可能残留的编辑快照（编辑态入口
        // 走 editScheduleEvent 直压页面，不经这里）
        if (page === 'eventform') deps.editingEvent.value = null
        deps.pushPage(page)
        deps.query.value = ''
        deps.searchBarRef.value?.focus()
        // AI 预设命令：打开 AI 页后自动发送预设提示词 / 日报生成（V4 批次5）
        if (page === 'ai' && entry.key.startsWith('ai:')) {
          const preset = entry.key.replace('ai:', '')
          if (preset === 'pomodoroReport') {
            // 番茄钟日报：聚合今日数据 → AI 页排队生成（无今日数据时不发）
            void deps.buildPomodoroDigest().then((digest) => {
              if (!digest) return
              void nextTick(() => {
                const aiPage = deps.pageRef.value as unknown as {
                  queueInitial?: (text: string) => void
                } | null
                aiPage?.queueInitial?.(digest)
              })
            })
          } else if (['translate', 'summarize', 'rewrite'].includes(preset)) {
            const typed = preset as 'translate' | 'summarize' | 'rewrite'
            void nextTick(() => {
              const aiPage = deps.pageRef.value as unknown as {
                sendPreset?: (p: 'translate' | 'summarize' | 'rewrite') => void
              } | null
              aiPage?.sendPreset?.(typed)
            })
          }
        }
      },
      // 参数化 Quicklink（URL 含 {query}）：胶囊内弹参数表单，
      // 搜索词里标题之外的部分作为参数初值（"github react" → 预填 "react"）
      openQuicklinkArg: deps.openQuicklinkArg,
      // MCP 工具（P-4②）：参数格与结果页都在胶囊里，两个入口都收在这一侧执行
      openMcpTool: deps.openMcpTool,
      // 带参数声明的插件命令（多参数命令）：胶囊内逐参数填写后带参打开插件
      openPluginArg: deps.openPluginArg
    })
    if (entry.action.type === 'plugin') {
      if (deps.pluginArgTarget.value) return // 已进入参数表单页，保留页栈
      // 刚进内联槽（P-1.6b）：这条命令还没执行，插件视图也没起来，什么都不该清
      if (deps.argTarget.value === entry) return
      if (deps.argTarget.value) deps.exitArgSlots() // 槽态指向别的命令 = 现场已失效，留着就是一张没人能填的填空条
      deps.pageStack.value = [] // 插件与内联页互斥
      deps.query.value = ''
      return // 插件打开后胶囊窗保留，进入插件交互
    }
  }

  return { runEntry }
}
