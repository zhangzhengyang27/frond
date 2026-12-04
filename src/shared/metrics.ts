/**
 * Frond · 本地使用指标契约（WP8-01）
 *
 * 主进程与设置页共用；只允许白名单事件/属性，避免把正文或路径带进统计。
 */
export const METRIC_EVENTS = [
  'app_launch',
  'action_completed',
  'context_action_opened',
  'context_action_completed',
  'agent_task_started',
  'agent_task_completed',
  'agent_approval_rejected',
  'provider_switched',
  'mcp_tool_called'
] as const

export type MetricEvent = (typeof METRIC_EVENTS)[number]
export type MetricProps = Record<string, string | number | boolean>

export interface MetricRow {
  id: number
  event: MetricEvent
  props: MetricProps
  createdAt: number
}

export const METRIC_EVENT_LABELS: Record<MetricEvent, string> = {
  app_launch: '应用启动',
  action_completed: 'AI 动作完成',
  context_action_opened: '上下文动作打开',
  context_action_completed: '上下文动作完成',
  agent_task_started: 'Agent 任务开始',
  agent_task_completed: 'Agent 任务完成',
  agent_approval_rejected: '审批被拒绝',
  provider_switched: '切换 Provider',
  mcp_tool_called: 'MCP 工具调用'
}
