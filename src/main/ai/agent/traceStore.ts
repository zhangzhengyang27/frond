/**
 * Frond · Agent 任务记录（WP4-03）
 *
 * 存 SQLite 的 pref_preferences（KV）里，不新建表：
 * - 任务记录是「可丢弃的本地审计」，最多 50 条，不需要关系查询；
 * - 复用 pref 避免再加一支迁移。
 *
 * 敏感参数在写入前脱敏：key/token/password/secret/authorization 一律替换。
 */
import { prefRepository } from '../../db/repos/PrefRepository'
import type { AIAgentTrace } from '../../../shared/aiAgent'
import { AI_AGENT_MAX_TRACES } from '../../../shared/aiAgent'

const KEY = 'ai.agent.traces'

export function redactAgentArgs(value: unknown, depth = 0): unknown {
  if (depth > 4) return '…'
  if (typeof value === 'string') return value.length > 300 ? `${value.slice(0, 300)}…` : value
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => redactAgentArgs(v, depth + 1))
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (/key|token|secret|password|authorization|credential/i.test(k)) out[k] = '[已脱敏]'
      else out[k] = redactAgentArgs(v, depth + 1)
    }
    return out
  }
  return value
}

function sanitize(trace: AIAgentTrace): AIAgentTrace {
  return {
    ...trace,
    steps: trace.steps.map((s) => ({
      ...s,
      args: redactAgentArgs(s.args) as Record<string, unknown>
    }))
  }
}

function readAll(): AIAgentTrace[] {
  const raw = prefRepository.get(KEY)
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as AIAgentTrace[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeAll(list: AIAgentTrace[]): void {
  prefRepository.set(KEY, JSON.stringify(list.slice(0, AI_AGENT_MAX_TRACES)))
}

export function saveAgentTrace(trace: AIAgentTrace): void {
  const list = readAll().filter((t) => t.id !== trace.id)
  writeAll([sanitize(trace), ...list])
}

export function listAgentTraces(): AIAgentTrace[] {
  return readAll()
}

export function getAgentTrace(id: string): AIAgentTrace | null {
  return readAll().find((t) => t.id === id) ?? null
}

export function deleteAgentTrace(id: string): boolean {
  const list = readAll()
  const next = list.filter((t) => t.id !== id)
  if (next.length === list.length) return false
  writeAll(next)
  return true
}

export function clearAgentTraces(): void {
  writeAll([])
}
