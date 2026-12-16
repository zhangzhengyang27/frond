<template>
  <div class="agent-panel">
    <div class="agent-head">
      <div class="agent-title">
        <AppIcon icon="robot-2-line" :size="15" />
        <span>任务模式</span>
        <span class="agent-state" :data-state="state">{{ stateLabel }}</span>
      </div>
      <div class="agent-head-ops">
        <button v-if="taskId && isRunning" class="agent-op danger" @mousedown.prevent="stop">
          停止
        </button>
        <button class="agent-op" @mousedown.prevent="toggleTraces">记录</button>
      </div>
    </div>

    <div v-if="!taskId && !tracesOpen" class="agent-hint">
      用自然语言描述任务。AI 会调用 notes / snippets / clipboard / calendar / reminders / focus /
      files 等工具；写入与删除仅限文档目录（或任务指定工作区），每次都要审批，删除不可“总是允许”。
    </div>

    <div v-if="steps.length > 0" class="agent-steps">
      <div v-for="step in steps" :key="step.index" class="agent-step" :data-status="step.status">
        <div class="agent-step-head">
          <span class="agent-step-no">{{ step.index }}</span>
          <span class="agent-step-tool">{{ step.tool }}</span>
          <span class="agent-step-risk" :data-risk="step.risk">{{ riskLabel(step.risk) }}</span>
          <span class="agent-step-status">{{ statusLabel(step.status) }}</span>
        </div>
        <div class="agent-step-args">{{ argsText(step.args) }}</div>
        <div v-if="step.summary" class="agent-step-summary">{{ step.summary }}</div>
      </div>
    </div>

    <div v-if="approval" class="agent-approval">
      <div class="agent-approval-title">需要你确认：{{ approval.title }}</div>
      <div class="agent-approval-impact">{{ approval.impact }}</div>
      <div v-if="approval.serverLabel" class="agent-approval-source">
        MCP 服务器：{{ approval.serverLabel }} · 工具：{{ approval.toolName ?? approval.tool }} ·
        目标：{{ approval.target === 'remote' ? '远程 HTTP' : '本机进程' }}
      </div>
      <div class="agent-approval-args">{{ argsText(approval.args) }}</div>
      <div class="agent-approval-actions">
        <button class="agent-btn primary" @mousedown.prevent="decide('allow_once')">
          允许一次
        </button>
        <button
          v-if="approval.risk !== 'destructive'"
          class="agent-btn"
          @mousedown.prevent="decide('allow_workspace')"
        >
          本工作区总是允许
        </button>
        <button class="agent-btn ghost" @mousedown.prevent="decide('deny')">拒绝</button>
      </div>
    </div>

    <div v-if="answer" class="agent-answer">
      <div class="agent-answer-head">最终回答</div>
      <AIMarkdown :content="answer" />
    </div>
    <div v-if="error" class="agent-error">{{ error }}</div>
    <div v-if="degraded" class="agent-degraded">当前模型未启用工具调用，本次已降级为普通回答。</div>

    <div v-if="tracesOpen" class="agent-traces">
      <div class="agent-traces-head">
        <span>最近任务</span>
        <button class="agent-op" @mousedown.prevent="loadTraces">刷新</button>
      </div>
      <div v-if="traces.length === 0" class="agent-hint">还没有任务记录</div>
      <div v-for="t in traces" :key="t.id" class="agent-trace">
        <div class="agent-trace-main" @mousedown.prevent="viewTrace(t.id)">
          <div class="agent-trace-prompt">{{ t.prompt }}</div>
          <div class="agent-trace-meta">
            {{ stateText(t.state) }} · {{ t.steps.length }} 步 · {{ formatTime(t.startedAt) }}
          </div>
        </div>
        <button class="agent-op" @mousedown.prevent="exportTrace(t.id)">导出</button>
        <button class="agent-op danger" @mousedown.prevent="removeTrace(t.id)">删除</button>
      </div>

      <div v-if="selectedTrace" class="agent-trace-detail">
        <div class="agent-trace-detail-head">
          <span>{{ selectedTrace.prompt }}</span>
          <button class="agent-op" @mousedown.prevent="selectedTrace = null">收起</button>
        </div>
        <div
          v-for="s in selectedTrace.steps"
          :key="s.index"
          class="agent-step"
          :data-status="s.status"
        >
          <div class="agent-step-head">
            <span class="agent-step-no">{{ s.index }}</span>
            <span class="agent-step-tool">{{ s.tool }}</span>
            <span class="agent-step-risk" :data-risk="s.risk">{{ riskLabel(s.risk) }}</span>
            <span class="agent-step-status">{{ statusLabel(s.status) }}</span>
          </div>
          <div class="agent-step-args">{{ argsText(s.args) }}</div>
          <div v-if="s.summary" class="agent-step-summary">{{ s.summary }}</div>
        </div>
        <div v-if="selectedTrace.answer" class="agent-trace-answer">
          <AIMarkdown :content="selectedTrace.answer" />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import AppIcon from '@components/AppIcon.vue'
import AIMarkdown from './AIMarkdown.vue'
import type {
  AIAgentApprovalDecision,
  AIAgentEvent,
  AIAgentState,
  AIAgentStep,
  AIAgentTrace
} from '@shared/aiAgent'

const emit = defineEmits<{
  (e: 'running', running: boolean): void
  (e: 'done', answer: string): void
}>()

const taskId = ref('')
const state = ref<AIAgentState>('idle')
const steps = ref<AIAgentStep[]>([])
const answer = ref('')
const error = ref('')
const degraded = ref(false)
const approval = ref<Extract<AIAgentEvent, { type: 'approval' }> | null>(null)
const tracesOpen = ref(false)
const traces = ref<AIAgentTrace[]>([])
const selectedTrace = ref<AIAgentTrace | null>(null)
let unsubscribe: (() => void) | null = null
/** invoke 还没返回 taskId 时早到的事件（主进程可能先发事件再回 invoke） */
let pendingEvents: AIAgentEvent[] = []

const isRunning = computed(
  () =>
    state.value === 'planning' ||
    state.value === 'executing' ||
    state.value === 'observing' ||
    state.value === 'awaiting_approval'
)

const STATE_LABELS: Record<AIAgentState, string> = {
  idle: '待命',
  planning: '规划中',
  awaiting_approval: '等待审批',
  executing: '执行中',
  observing: '整理结果',
  done: '完成',
  failed: '失败',
  cancelled: '已停止'
}
const stateLabel = computed(() => STATE_LABELS[state.value])

function stateText(s: AIAgentState): string {
  return STATE_LABELS[s] ?? s
}

function riskLabel(risk: string): string {
  return risk === 'read'
    ? '只读'
    : risk === 'write'
      ? '写入'
      : risk === 'destructive'
        ? '删除'
        : '外部'
}

function statusLabel(status: string): string {
  return (
    {
      pending: '等待',
      awaiting_approval: '待审批',
      running: '执行中',
      ok: '成功',
      error: '失败',
      denied: '已拒绝'
    }[status] ?? status
  )
}

function argsText(args: Record<string, unknown>): string {
  try {
    return JSON.stringify(args)
  } catch {
    return String(args)
  }
}

function formatTime(ts: number): string {
  if (!ts) return ''
  return new Date(ts).toLocaleString('zh-CN', { hour12: false })
}

function applyEvent(event: AIAgentEvent): void {
  // taskId 尚未拿到时先缓存，拿到后按序回放；直接丢弃会让启动瞬间的
  // planning / degraded 事件消失（降级提示永远不显示）
  if (!taskId.value) {
    pendingEvents.push(event)
    return
  }
  if (event.taskId !== taskId.value) return
  if (event.type === 'state') {
    state.value = event.state
    emit('running', isRunning.value)
  } else if (event.type === 'step') {
    const i = steps.value.findIndex((s) => s.index === event.step.index)
    if (i >= 0) steps.value.splice(i, 1, event.step)
    else steps.value.push(event.step)
  } else if (event.type === 'approval') {
    approval.value = event
  } else if (event.type === 'final') {
    answer.value = event.answer
    approval.value = null
    emit('done', event.answer)
    emit('running', false)
  } else if (event.type === 'error') {
    error.value = event.error
    approval.value = null
    emit('running', false)
  } else if (event.type === 'degraded') {
    degraded.value = true
  }
}

async function start(prompt: string): Promise<boolean> {
  if (isRunning.value) return false
  taskId.value = ''
  pendingEvents = []
  state.value = 'planning'
  steps.value = []
  answer.value = ''
  error.value = ''
  degraded.value = false
  approval.value = null
  tracesOpen.value = false
  const r = await window.api.ai.agentRun({ prompt })
  if (!r.ok || !r.taskId) {
    pendingEvents = []
    state.value = 'failed'
    error.value = r.error ?? '任务启动失败'
    emit('running', false)
    return false
  }
  taskId.value = r.taskId
  const queued = pendingEvents
  pendingEvents = []
  for (const event of queued) applyEvent(event)
  emit('running', isRunning.value)
  return true
}

async function stop(): Promise<void> {
  if (!taskId.value) return
  await window.api.ai.agentStop(taskId.value)
}

async function decide(decision: AIAgentApprovalDecision): Promise<void> {
  if (!taskId.value || !approval.value) return
  await window.api.ai.agentApprove(taskId.value, approval.value.callId, decision)
  approval.value = null
}

async function toggleTraces(): Promise<void> {
  tracesOpen.value = !tracesOpen.value
  if (tracesOpen.value) await loadTraces()
}

async function loadTraces(): Promise<void> {
  traces.value = await window.api.ai.agentTraceList()
}

async function removeTrace(id: string): Promise<void> {
  await window.api.ai.agentTraceDelete(id)
  if (selectedTrace.value?.id === id) selectedTrace.value = null
  await loadTraces()
}

async function viewTrace(id: string): Promise<void> {
  selectedTrace.value = await window.api.ai.agentTraceGet(id)
}

async function exportTrace(id: string): Promise<void> {
  const trace = await window.api.ai.agentTraceGet(id)
  if (!trace) return
  try {
    await navigator.clipboard.writeText(JSON.stringify(trace, null, 2))
    error.value = ''
    selectedTrace.value = trace
  } catch {
    error.value = '导出失败：无法写剪贴板'
  }
}

onMounted(() => {
  unsubscribe = window.api.ai.onAgentEvent(applyEvent)
})
onBeforeUnmount(() => unsubscribe?.())

defineExpose({ start, stop })
</script>

<style scoped src="./AgentTaskPanel.css"></style>
