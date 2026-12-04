/**
 * Frond · 插件上下文动作宿主（WP2-03）
 *
 * 插件只在 plugin.json 里声明 prompt，执行由宿主完成：
 * - 插件进程不参与、拿不到原始上下文，也拿不到 AI Key；
 * - 没有 `ai.run` 权限的动作在列表阶段就过滤掉（不是点了才报错）；
 * - 执行前授权 + 每插件每分钟限流，避免一个插件刷爆模型额度。
 */
import type { PluginContextActionDef } from '../../shared/plugin-protocol'
import { listPlugins } from './pluginStore'
import { log } from '../services/LogService'

const RATE_WINDOW_MS = 60_000
const RATE_MAX_PER_WINDOW = 8
const buckets = new Map<string, number[]>()

function hasAiRun(permissions: string[] | undefined): boolean {
  return Array.isArray(permissions) && permissions.includes('ai.run')
}

export function listPluginContextActions(): PluginContextActionDef[] {
  const out: PluginContextActionDef[] = []
  for (const plugin of listPlugins()) {
    if (!plugin.enabled || !hasAiRun(plugin.permissions)) continue
    for (const action of plugin.contextActions ?? []) {
      out.push({
        ...action,
        pluginId: plugin.id,
        pluginName: plugin.name,
        output: action.output ?? 'preview'
      })
    }
  }
  return out
}

export type PluginContextAuthorizeError = 'unknown' | 'disabled' | 'permission' | 'rate-limit'

export function authorizePluginContextAction(
  pluginId: string,
  actionId: string
): { ok: boolean; error?: PluginContextAuthorizeError } {
  const plugin = listPlugins().find((item) => item.id === pluginId)
  if (!plugin) return { ok: false, error: 'unknown' }
  if (!plugin.enabled) return { ok: false, error: 'disabled' }
  if (!hasAiRun(plugin.permissions)) return { ok: false, error: 'permission' }
  if (!(plugin.contextActions ?? []).some((action) => action.id === actionId)) {
    return { ok: false, error: 'unknown' }
  }

  const now = Date.now()
  const recent = (buckets.get(pluginId) ?? []).filter((at) => now - at < RATE_WINDOW_MS)
  if (recent.length >= RATE_MAX_PER_WINDOW) {
    buckets.set(pluginId, recent)
    log.warn('pluginContextActions', `${pluginId} 触发限流（${RATE_MAX_PER_WINDOW}/min）`)
    return { ok: false, error: 'rate-limit' }
  }
  recent.push(now)
  buckets.set(pluginId, recent)
  return { ok: true }
}

/** 测试用：清空限流桶 */
export function resetPluginContextActionRateLimit(): void {
  buckets.clear()
}
