/**
 * Frond · 只读 Agent 环（WP4-02）
 *
 * 状态机：
 *   planning → (executing → observing)* → done | failed | cancelled
 * 需要审批时插入 awaiting_approval。
 *
 * 硬约束：
 * - 8 步 / 12 次工具调用 / 2 分钟
 * - 读工具自动执行；写/外部/破坏性逐次审批
 * - 模型不支持 tools 时降级为普通回答，不伪装 Agent
 * - 停止 1 秒内生效（AbortController + 每轮检查）
 */
import { randomUUID } from 'node:crypto'
import type { AIChatMessage } from '../../../shared/ai'
import type {
  AIAgentApprovalDecision,
  AIAgentEvent,
  AIAgentRunRequest,
  AIAgentState,
  AIAgentStep,
  AIAgentTrace
} from '../../../shared/aiAgent'
import {
  AI_AGENT_MAX_MS,
  AI_AGENT_MAX_STEPS,
  AI_AGENT_MAX_TOOL_CALLS
} from '../../../shared/aiAgent'
import type { AIToolCall, AIToolResult, AIToolSpec } from '../../../shared/aiTools'
import type { ToolRegistry } from '../tools/registry'
import { saveAgentTrace } from './traceStore'
import { metricsService } from '../../services/MetricsService'

export interface AgentModelReply {
  content: string
  toolCalls: AIToolCall[]
}

export type AgentCallModel = (
  messages: AIChatMessage[],
  tools: AIToolSpec[],
  signal: AbortSignal
) => Promise<AgentModelReply>

export interface AgentEventSink {
  send(channel: string, payload: unknown): void
  isDestroyed(): boolean
}

interface TaskRecord {
  id: string
  trace: AIAgentTrace
  controller: AbortController
  sink: AgentEventSink
  approvals: Map<string, (decision: AIAgentApprovalDecision | 'aborted') => void>
  workspaceApprovals: Set<string>
}

const EVENT_CHANNEL = 'ai:agent:event'
const APPROVAL_TIMEOUT_MS = 2 * 60 * 1000

function now(): number {
  return Date.now()
}

function summarize(text: string, max = 240): string {
  return text.length > max ? `${text.slice(0, max)}…` : text
}

/**
 * Agent 管理器：一个实例管所有进行中的任务。
 * 不直接依赖 Electron/WebContents，测试可注入假 sink 与假模型。
 */
export class AgentTaskManager {
  private readonly tasks = new Map<string, TaskRecord>()

  constructor(
    private readonly registry: ToolRegistry,
    private readonly callModel: AgentCallModel,
    private readonly toolsAvailable: () => boolean = () => true
  ) {}

  list(): string[] {
    return [...this.tasks.keys()]
  }

  start(
    request: AIAgentRunRequest,
    sink: AgentEventSink
  ): { ok: boolean; taskId?: string; error?: string } {
    const prompt = (request.prompt ?? '').trim()
    if (!prompt) return { ok: false, error: '任务描述为空' }
    if (this.tasks.size > 0) return { ok: false, error: '已有任务在运行，请先停止' }
    const id = randomUUID()
    const controller = new AbortController()
    const trace: AIAgentTrace = {
      id,
      prompt,
      ...(request.workspace ? { workspace: request.workspace } : {}),
      state: 'idle',
      steps: [],
      answer: '',
      startedAt: now()
    }
    this.tasks.set(id, {
      id,
      trace,
      controller,
      sink,
      approvals: new Map(),
      workspaceApprovals: new Set()
    })
    // 延后到下一拍再启动：先让 invoke 把 taskId 返回给渲染端，否则同步发出的
    // planning/degraded 事件会早于 taskId 到达渲染端，被 taskId 过滤丢弃
    setImmediate(() => {
      void this.run(id, request).finally(() => this.tasks.delete(id))
    })
    metricsService.record('agent_task_started', { workspace: !!request.workspace })
    return { ok: true, taskId: id }
  }

  stop(taskId: string): boolean {
    const task = this.tasks.get(taskId)
    if (!task) return false
    // abort 会同步触发 approveCall 里的 onAbort（按 aborted 结算），
    // 这里不再把审批当作 deny，否则停止会被误报成「用户拒绝」
    task.controller.abort(new Error('user-stop'))
    task.approvals.clear()
    return true
  }

  approve(taskId: string, callId: string, decision: AIAgentApprovalDecision): boolean {
    const task = this.tasks.get(taskId)
    if (!task) return false
    const resolve = task.approvals.get(callId)
    if (!resolve) return false
    task.approvals.delete(callId)
    resolve(decision)
    return true
  }

  /** 测试/UI 只读快照 */
  getTrace(taskId: string): AIAgentTrace | null {
    return this.tasks.get(taskId)?.trace ?? null
  }

  private emit(task: TaskRecord, event: AIAgentEvent): void {
    if (task.sink.isDestroyed()) {
      task.controller.abort(new Error('窗口已关闭'))
      return
    }
    try {
      task.sink.send(EVENT_CHANNEL, event)
    } catch {
      task.controller.abort(new Error('窗口已关闭'))
    }
  }

  private setState(task: TaskRecord, state: AIAgentState): void {
    task.trace.state = state
    this.emit(task, { taskId: task.id, type: 'state', state })
  }

  private finish(task: TaskRecord, state: AIAgentState, answer: string, error?: string): void {
    task.trace.state = state
    task.trace.answer = answer
    if (error) task.trace.error = error
    task.trace.endedAt = now()
    try {
      saveAgentTrace(task.trace)
    } catch (e) {
      // trace 落盘失败（磁盘满/库被锁）不能让整个任务或主进程崩掉
      console.error('[agent] trace 保存失败:', e)
    }
    this.emit(task, { taskId: task.id, type: 'state', state })
    metricsService.record('agent_task_completed', {
      state,
      steps: task.trace.steps.length,
      degraded: !!task.trace.degraded
    })
    if (state === 'done') {
      this.emit(task, { taskId: task.id, type: 'final', answer, traceId: task.trace.id })
    } else if (state === 'failed') {
      this.emit(task, {
        taskId: task.id,
        type: 'error',
        error: error ?? '任务失败',
        traceId: task.trace.id
      })
    }
  }

  private approveCall(
    task: TaskRecord,
    call: AIToolCall,
    spec: AIToolSpec,
    step: AIAgentStep
  ): Promise<'allow' | 'deny' | 'aborted'> {
    if (spec.risk === 'read' || (spec.autoApprove && spec.risk !== 'destructive')) {
      return Promise.resolve('allow')
    }
    if (spec.risk !== 'destructive' && task.workspaceApprovals.has(spec.name)) {
      return Promise.resolve('allow')
    }
    const callId = call.id
    step.status = 'awaiting_approval'
    this.setState(task, 'awaiting_approval')
    this.emit(task, {
      taskId: task.id,
      type: 'approval',
      callId,
      tool: spec.name,
      title: spec.title,
      args: step.args,
      risk: spec.risk,
      impact: impactOf(spec.risk),
      ...(spec.serverLabel ? { serverLabel: spec.serverLabel } : {}),
      ...(spec.serverId ? { toolName: spec.name.split('.').slice(2).join('.') } : {}),
      ...(spec.target ? { target: spec.target } : {})
    })
    return new Promise<'allow' | 'deny' | 'aborted'>((resolve) => {
      let settled = false
      const done = (decision: AIAgentApprovalDecision | 'aborted'): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        task.controller.signal.removeEventListener('abort', onAbort)
        task.approvals.delete(callId)
        if (decision === 'allow_workspace' && spec.risk !== 'destructive') {
          task.workspaceApprovals.add(spec.name)
        }
        if (decision === 'deny') {
          metricsService.record('agent_approval_rejected', {
            risk: spec.risk,
            source: spec.source
          })
        }
        resolve(decision === 'aborted' ? 'aborted' : decision === 'deny' ? 'deny' : 'allow')
      }
      const timer = setTimeout(() => done('deny'), APPROVAL_TIMEOUT_MS)
      const onAbort = (): void => done('aborted')
      task.controller.signal.addEventListener('abort', onAbort, { once: true })
      task.approvals.set(callId, done)
    })
  }

  private async run(id: string, request: AIAgentRunRequest): Promise<void> {
    const task = this.tasks.get(id)
    if (!task) return
    const maxSteps = Math.min(
      Math.max(request.maxSteps ?? AI_AGENT_MAX_STEPS, 1),
      AI_AGENT_MAX_STEPS
    )
    const started = now()
    const messages: AIChatMessage[] = [
      {
        role: 'system',
        content:
          '你是 Frond 的任务助手。你可以调用工具来完成用户请求。' +
          '规则：一次只做必要的工具调用；不要编造工具结果；工具失败时最多重试一次；' +
          '最终回答用中文，并说明你查了什么。没有合适工具时直接回答，不要假装调用。'
      },
      { role: 'user', content: request.prompt }
    ]
    let toolCalls = 0
    let lastContent = ''
    let usedTools = false

    try {
      this.setState(task, 'planning')
      // 模型能力标记明确 tools=false：直接降级，不先发一次注定失败的 tools 请求
      if (!this.toolsAvailable()) {
        this.emit(task, { taskId: task.id, type: 'degraded', reason: '当前模型未标记工具调用能力' })
        const plain = await this.callModel(messages, [], task.controller.signal)
        task.trace.degraded = true
        this.finish(task, 'done', plain.content || '模型没有返回内容')
        return
      }
      while (true) {
        if (task.controller.signal.aborted) {
          this.finish(task, 'cancelled', lastContent, '已停止')
          return
        }
        if (now() - started > AI_AGENT_MAX_MS) {
          this.finish(task, 'failed', lastContent, '任务超过 2 分钟上限，已安全终止')
          return
        }
        let reply: AgentModelReply
        try {
          reply = await this.callModel(messages, this.registry.list(), task.controller.signal)
        } catch (error) {
          if (task.controller.signal.aborted) {
            this.finish(task, 'cancelled', lastContent, '已停止')
            return
          }
          const message = error instanceof Error ? error.message : String(error)
          // 首次调用就因 tools 被端点拒绝：降级为普通回答，不伪装 Agent
          if (!usedTools && isToolsUnsupportedError(message)) {
            this.emit(task, { taskId: task.id, type: 'degraded', reason: message })
            try {
              const plain = await this.callModel(messages, [], task.controller.signal)
              task.trace.degraded = true
              this.finish(task, 'done', plain.content || '模型没有返回内容')
              return
            } catch (fallbackError) {
              this.finish(
                task,
                'failed',
                '',
                fallbackError instanceof Error ? fallbackError.message : String(fallbackError)
              )
              return
            }
          }
          this.finish(task, 'failed', lastContent, message)
          return
        }

        lastContent = reply.content || lastContent
        // 停止可能发生在模型返回的同时：先于“完成”判断，避免把中止当正常答案
        if (task.controller.signal.aborted) {
          this.finish(task, 'cancelled', lastContent, '已停止')
          return
        }
        if (reply.toolCalls.length === 0) {
          this.finish(task, 'done', reply.content || '模型没有返回内容')
          return
        }
        if (toolCalls + reply.toolCalls.length > AI_AGENT_MAX_TOOL_CALLS) {
          this.finish(task, 'failed', lastContent, '工具调用超过 12 次上限，已安全终止')
          return
        }
        if (task.trace.steps.length >= maxSteps) {
          this.finish(task, 'failed', lastContent, `达到 ${maxSteps} 步上限，已安全终止`)
          return
        }

        // 空 id 的 tool_call 会让后续 tool 消息的 tool_call_id 为空串（严格端点会 400）
        for (const c of reply.toolCalls) {
          if (!c.id) c.id = randomUUID()
        }
        messages.push({
          role: 'assistant',
          content: reply.content || '',
          tool_calls: reply.toolCalls.map((c) => ({
            id: c.id,
            type: 'function' as const,
            function: { name: c.name, arguments: c.arguments }
          }))
        })

        for (const call of reply.toolCalls) {
          if (task.controller.signal.aborted) {
            this.finish(task, 'cancelled', lastContent, '已停止')
            return
          }
          // 步数上限要在审批之前判：否则一次回复含多个 tool call 超出上限时，
          // 会先弹审批，用户批准后才终止，实际并未执行
          if (task.trace.steps.length >= maxSteps) {
            this.finish(task, 'failed', lastContent, `达到 ${maxSteps} 步上限，已安全终止`)
            return
          }
          toolCalls += 1
          const spec = this.registry.get(this.registry.resolveCallName(call.name))
          const step: AIAgentStep = {
            index: task.trace.steps.length + 1,
            tool: spec?.name ?? call.name,
            args: parseArgs(call.arguments),
            risk: spec?.risk ?? 'read',
            status: 'pending',
            startedAt: now()
          }
          task.trace.steps.push(step)
          const decision = spec ? await this.approveCall(task, call, spec, step) : 'deny'
          if (decision === 'aborted' || task.controller.signal.aborted) {
            // 等待审批期间用户点击了停止：按取消收尾，不能误报成「用户拒绝」
            step.status = 'error'
            step.error = '已停止'
            step.endedAt = now()
            this.emit(task, { taskId: task.id, type: 'step', step: { ...step } })
            this.finish(task, 'cancelled', lastContent, '已停止')
            return
          }
          if (decision === 'deny') {
            step.status = 'denied'
            step.error = '用户拒绝'
            step.endedAt = now()
            this.emit(task, { taskId: task.id, type: 'step', step: { ...step } })
            this.finish(task, 'failed', lastContent, `用户拒绝执行 ${step.tool}，任务已终止`)
            return
          }

          step.status = 'running'
          this.setState(task, 'executing')
          this.emit(task, { taskId: task.id, type: 'step', step: { ...step } })
          const result = await this.execute(task, call)
          step.status = result.ok ? 'ok' : 'error'
          step.summary = summarize(result.content)
          if (!result.ok) step.error = result.error ?? result.content
          step.endedAt = now()
          if (result.ok) usedTools = true
          this.emit(task, { taskId: task.id, type: 'step', step: { ...step } })
          this.setState(task, 'observing')
          messages.push({
            role: 'tool',
            tool_call_id: call.id,
            name: step.tool,
            content: result.content
          })
          // 失败不自动重试同一工具：模型看到错误后自行决定是否换参数/换工具
        }
      }
    } catch (error) {
      if (task.controller.signal.aborted) {
        this.finish(task, 'cancelled', lastContent, '已停止')
        return
      }
      this.finish(
        task,
        'failed',
        lastContent,
        error instanceof Error ? error.message : String(error)
      )
    }
  }

  private async execute(task: TaskRecord, call: AIToolCall): Promise<AIToolResult> {
    const ctx = {
      taskId: task.id,
      ...(task.trace.workspace ? { workspace: task.trace.workspace } : {}),
      signal: task.controller.signal,
      // 本 call 已在 approveCall 里拿到“允许一次”；registry 的二次询问直接放行
      approve: async (c: AIToolCall, spec: AIToolSpec) =>
        task.workspaceApprovals.has(spec.name) || c.id === call.id
    }
    return this.registry.execute(call, ctx)
  }
}

/**
 * 只有明确的「端点不支持 tools」错误才降级为普通回答。
 * 不能用 /tool|function|400/ 这类宽匹配：401/429 的响应文本里若带 function
 * 或请求 id 里含 400，会被误判并多打一次请求，掩盖真实错误。
 */
function isToolsUnsupportedError(message: string): boolean {
  if (!/tool|function|工具/i.test(message)) return false
  return /unsupported|not\s+support|does\s+not\s+support|doesn'?t\s+support|not\s+allowed|not\s+available|不支持|unknown\s+field|unrecognized|invalid\s+param|invalid_request|invalid\s+value|unexpected|no\s+endpoints?/i.test(
    message
  )
}

function parseArgs(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw || '{}') as unknown
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

function impactOf(risk: AIToolSpec['risk']): string {
  if (risk === 'write') return '会修改本地文件或数据，执行前已做备份'
  if (risk === 'destructive') return '会删除本地文件或数据，无法自动恢复'
  if (risk === 'external') return '会把数据发送到外部服务'
  return '只读取本地数据'
}
