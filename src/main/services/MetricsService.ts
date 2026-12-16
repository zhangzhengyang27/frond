/**
 * Frond · 本地使用指标（WP8-01）
 *
 * 设计底线：
 * - 只落 SQLite，不发网络请求；
 * - 只收白名单事件与白名单属性，属性值截断 100 字；
 * - 正文 / 路径 / URL / 密钥没有入口（键不在白名单里，值也不做自由文本）；
 * - 写失败只记日志，绝不阻断主功能；
 * - 默认保留 180 天，导出 JSON / 清空由用户手动触发。
 */
import { database } from '../db/database'
import { log } from './LogService'
import {
  METRIC_EVENTS,
  type MetricEvent,
  type MetricProps,
  type MetricRow
} from '../../shared/metrics'

export {
  METRIC_EVENTS,
  type MetricEvent,
  type MetricProps,
  type MetricRow
} from '../../shared/metrics'

/** 每个事件允许的属性；不在表里的键直接丢弃 */
const EVENT_PROPS: Record<MetricEvent, string[]> = {
  app_launch: ['version', 'platform'],
  action_completed: ['action', 'group', 'ok'],
  context_action_opened: ['source'],
  context_action_completed: ['source', 'ok'],
  agent_task_started: ['model', 'workspace'],
  agent_task_completed: ['state', 'steps', 'degraded'],
  agent_approval_rejected: ['risk', 'source'],
  provider_switched: ['provider'],
  mcp_tool_called: ['server', 'tool', 'ok']
}

/** `workspace` 只记「有/没有」，不记路径本身 */
const BOOLEAN_ONLY = new Set(['workspace'])

export function sanitizeMetric(
  event: string,
  props: unknown
): { event: MetricEvent; props: MetricProps } | null {
  if (!METRIC_EVENTS.includes(event as MetricEvent)) return null
  const allowed = new Set(EVENT_PROPS[event as MetricEvent])
  const raw = props && typeof props === 'object' && !Array.isArray(props) ? props : {}
  const out: MetricProps = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!allowed.has(k)) continue
    if (BOOLEAN_ONLY.has(k)) {
      out[k] = typeof v === 'string' ? v.length > 0 : v === true
      continue
    }
    if (typeof v === 'boolean' || typeof v === 'number') {
      if (typeof v === 'number' && !Number.isFinite(v)) continue
      out[k] = typeof v === 'number' ? Math.round(v) : v
    } else if (typeof v === 'string') {
      out[k] = v.slice(0, 100)
    }
  }
  return { event: event as MetricEvent, props: out }
}

interface Row {
  id: number
  event: string
  props_json: string
  created_at: number
}

const RETENTION_DAYS = 180

export class MetricsService {
  private pruneAt = 0

  constructor(
    private readonly getDb: () => import('better-sqlite3').Database = () => database.handle
  ) {}

  record(event: MetricEvent, props: MetricProps = {}): void {
    const clean = sanitizeMetric(event, props)
    if (!clean) return
    try {
      const now = Date.now()
      const db = this.getDb()
      db.prepare('INSERT INTO metrics_events (event, props_json, created_at) VALUES (?, ?, ?)').run(
        clean.event,
        JSON.stringify(clean.props),
        now
      )
      // 每天最多清一次过期行，不放在每次写入路径上
      if (now - this.pruneAt > 86_400_000) {
        this.pruneAt = now
        db.prepare('DELETE FROM metrics_events WHERE created_at < ?').run(
          now - RETENTION_DAYS * 86_400_000
        )
      }
    } catch (error) {
      log.warn('metrics', `record failed: ${(error as Error).message}`)
    }
  }

  list(limit = 200): MetricRow[] {
    try {
      const rows = this.getDb()
        .prepare<Row>(
          'SELECT id, event, props_json, created_at FROM metrics_events ORDER BY id DESC LIMIT ?'
        )
        .all(limit)
      return rows.map((r) => this.toRow(r))
    } catch {
      return []
    }
  }

  stats(): Array<{ event: MetricEvent; count: number }> {
    try {
      const rows = this.getDb()
        .prepare<{ event: string; count: number }>(
          'SELECT event, COUNT(*) AS count FROM metrics_events GROUP BY event ORDER BY count DESC'
        )
        .all()
      return rows
        .filter((r): r is { event: MetricEvent; count: number } =>
          METRIC_EVENTS.includes(r.event as MetricEvent)
        )
        .map((r) => ({ event: r.event, count: r.count }))
    } catch {
      return []
    }
  }

  exportJson(): string {
    return JSON.stringify(
      {
        schema: 1,
        exportedAt: new Date().toISOString(),
        retentionDays: RETENTION_DAYS,
        events: this.list(10_000)
      },
      null,
      2
    )
  }

  clear(): number {
    try {
      return this.getDb().prepare('DELETE FROM metrics_events').run().changes
    } catch {
      return 0
    }
  }

  private toRow(r: Row): MetricRow {
    let props: MetricProps = {}
    try {
      const parsed = JSON.parse(r.props_json) as unknown
      props =
        parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? (parsed as MetricProps)
          : {}
    } catch {
      props = {}
    }
    return { id: r.id, event: r.event as MetricEvent, props, createdAt: r.created_at }
  }
}

export const metricsService = new MetricsService()
