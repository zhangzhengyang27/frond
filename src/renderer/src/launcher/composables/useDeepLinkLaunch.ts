/**
 * Frond · B4 命令级深链的执行段（`frond://run/<key>?<arg>=<v>`）
 *
 * 主进程只负责「唤起胶囊 + 把 key/args 转交过来」，这里负责把它落到一条真命令上：
 *
 * - **只在当前命令表里查 key**：主进程手里没有注册表，替它认定一份只会两边漂移。
 *   查不到就当没这条链接（log 一条，不弹窗——用户点了个链接却弹错误框更糟）。
 * - **冷启动要等**：深链可能在胶囊刚建、命令表还在异步加载时到达，先等一轮再查。
 * - **带参数走内联槽**：按 `slot.id` 填（`slotValuesFromArgs`），必填齐了直接提交，
 *   缺的停在槽态让用户补完——不能拿半填的参数去跑命令。
 *
 * 从 LauncherApp 抽出来的直接原因是体量棘轮（1000 行），顺带让这段能被单测覆盖。
 */
import type { Ref } from 'vue'
import type { CommandEntry } from '@shared/commands'
import { argLayoutOf, missingRequiredIndexes, slotValuesFromArgs } from '@shared/argSlots'

export interface DeepLinkLaunchDeps {
  /** 合并后的全部命令（Registry / 静态 / 插件 / MCP / 脚本） */
  entries: Ref<CommandEntry[]>
  /** 冷启动兜底：查不到 key 时把这几个源重拉一遍再查 */
  loadAllSources: () => Promise<unknown>
  exitArgSlots: () => void
  enterArgSlots: (target: CommandEntry) => boolean
  setArgValue: (index: number, value: string) => void
  submitArgSlots: () => void
  argValues: Ref<string[]>
  runEntry: (entry: CommandEntry) => void | Promise<void>
  /** 查不到 key 时的日志口（测试里可断言「没有静默成功」） */
  warn?: (message: string, detail?: unknown) => void
}

export function useDeepLinkLaunch(deps: DeepLinkLaunchDeps) {
  /** 返回是否真的落到了某条命令上；false = 链接被忽略 */
  async function runDeepLink(payload: {
    key?: unknown
    args?: unknown
  }): Promise<boolean | undefined> {
    const key = typeof payload?.key === 'string' ? payload.key.trim() : ''
    if (!key) return false
    const args =
      payload.args && typeof payload.args === 'object'
        ? (payload.args as Record<string, string>)
        : {}
    const find = (): CommandEntry | undefined => deps.entries.value.find((e) => e.key === key)
    let entry = find()
    if (!entry) {
      await deps.loadAllSources()
      entry = find()
    }
    if (!entry) {
      ;(deps.warn ?? ((m, d) => console.warn(m, d)))(
        '[launcher] frond://run 指向未知命令，忽略：',
        key
      )
      return false
    }
    deps.exitArgSlots()
    const layout = argLayoutOf(entry)
    if (layout.kind === 'inline' && layout.slots.length > 0 && Object.keys(args).length > 0) {
      if (deps.enterArgSlots(entry)) {
        const values = slotValuesFromArgs(layout.slots, args)
        values.forEach((v, i) => deps.setArgValue(i, v))
        if (missingRequiredIndexes(layout.slots, deps.argValues.value).length === 0) {
          deps.submitArgSlots()
        }
        return true
      }
    }
    await deps.runEntry(entry)
    return true
  }

  return { runDeepLink }
}
