/**
 * Frond · AI Agent 契约（WP4-02/03）
 *
 * 状态机与事件都放共享层：主进程发、渲染端渲染同一份类型，
 * 避免「后端说 awaiting_approval、前端只认识 waiting」的漂移。
 */
import type { ToolRisk } from './aiTools'

export type AIAgentState =
  | 'idle'
  | 'planning'
  | 'awaiting_approval'
  | 'executing'
  | 'observing'
  | 'done'
  | 'failed'
  | 'cancelled'

export type AIAgentApprovalDecision = 'allow_once' | 'allow_workspace' | 'deny'

export interface AIAgentRunRequest {
  prompt: string
  /** 工作区路径；审批里的“本工作区总是允许”按它记账 */
  workspace?: string
  /** 最多步数，默认 8，硬上限 8 */
  maxSteps?: number
}

export interface AIAgentStep {
  index: number
  tool: string
  args: Record<string, unknown>
  risk: ToolRisk
  status: 'pending' | 'awaiting_approval' | 'running' | 'ok' | 'error' | 'denied'
  summary?: string
  error?: string
  startedAt: number
  endedAt?: number
}

export interface AIAgentTrace {
  id: string
  prompt: string
  workspace?: string
  state: AIAgentState
  steps: AIAgentStep[]
  answer: string
  error?: string
  startedAt: number
  endedAt?: number
  model?: string
  /** 降级：模型不支持 tools，只做了普通回答 */
  degraded?: boolean
}

export type AIAgentEvent =
  | { taskId: string; type: 'state'; state: AIAgentState }
  | { taskId: string; type: 'step'; step: AIAgentStep }
  | {
      taskId: string
      type: 'approval'
      callId: string
      tool: string
      title: string
      args: Record<string, unknown>
      risk: ToolRisk
      /** 影响说明，给审批卡第二行 */
      impact: string
      /** MCP 等外部来源：服务器名、原始工具名、连通目标 */
      serverLabel?: string
      toolName?: string
      target?: 'local' | 'remote'
    }
  | { taskId: string; type: 'delta'; delta: string }
  | { taskId: string; type: 'final'; answer: string; traceId: string }
  | { taskId: string; type: 'error'; error: string; traceId?: string }
  | { taskId: string; type: 'degraded'; reason: string }

export const AI_AGENT_MAX_STEPS = 8
export const AI_AGENT_MAX_TOOL_CALLS = 12
export const AI_AGENT_MAX_MS = 2 * 60 * 1000
export const AI_AGENT_MAX_TRACES = 50
