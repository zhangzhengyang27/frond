/**
 * Frond · 本地使用指标 IPC（WP8-01）
 */
import { typedHandle } from '../ipc/typedIpc'
import { metricsService } from '../services/MetricsService'

export function registerMetricsIpc(): void {
  typedHandle('metrics:record', (_e, req) => {
    metricsService.record(req.event, req.props ?? {})
  })
  typedHandle('metrics:list', (_e, req) => metricsService.list(req.limit ?? 200))
  typedHandle('metrics:stats', () => metricsService.stats())
  typedHandle('metrics:exportJson', () => metricsService.exportJson())
  typedHandle('metrics:clear', () => metricsService.clear())
}
