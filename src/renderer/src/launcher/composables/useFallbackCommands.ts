/**
 * Frond · 兜底命令（Fallback Commands）
 *
 * 搜索无结果时给的那几条「搜索网页 / 打开文件」类命令，对标 Raycast：
 * 用户在启动器管理页可以停用、可以调顺序，所以这里是「配置 + 派生列表」两件事。
 *
 * 从 LauncherApp 抽出来的原因只有一个：体量棘轮（1000 行）。行为没动——
 * 读取失败一律按「全启用 + 默认序」处理，不能让偏好读不出来就把兜底清空。
 */
import { computed, ref, type Ref } from 'vue'
import {
  DEFAULT_FALLBACK_COMMANDS,
  renderFallbackCommand,
  sortFallbackCommands,
  type FallbackCommand
} from '@shared/fallbackCommands'

export function useFallbackCommands(query: Ref<string>) {
  /** 被用户停用的兜底命令 id（启动器管理页可配；唤起时重读，V4 P0-3） */
  const fallbackDisabled = ref<string[]>([])
  /** 兜底命令的用户自定义顺序（id 列表；未收录的保持默认相对序随后） */
  const fallbackOrder = ref<string[]>([])

  async function loadFallbackConfig(): Promise<void> {
    try {
      ;[fallbackDisabled.value, fallbackOrder.value] = await Promise.all([
        window.api.preferences.getFallbackDisabled(),
        window.api.preferences.getFallbackOrder()
      ])
    } catch {
      /* 读取失败按全启用 + 默认序处理 */
    }
  }

  const fallbackCommands = computed<FallbackCommand[]>(() => {
    const q = query.value.trim()
    if (!q) return []
    return sortFallbackCommands(
      DEFAULT_FALLBACK_COMMANDS.filter((cmd) => !fallbackDisabled.value.includes(cmd.id)),
      fallbackOrder.value
    ).map((cmd) => renderFallbackCommand(cmd, q))
  })

  return { fallbackCommands, loadFallbackConfig }
}
