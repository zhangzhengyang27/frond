<template>
  <div v-if="visible" class="ai-action-overlay" @mousedown.prevent="onOverlay">
    <div ref="panelRef" class="ai-action-panel" tabindex="-1" @mousedown.stop>
      <div class="ai-action-head">
        <div class="ai-action-heading">
          <div class="ai-action-title">{{ title }}</div>
          <div class="ai-action-context">{{ contextLabelText }}</div>
        </div>
        <button
          class="ai-action-close"
          type="button"
          :disabled="phase === 'running'"
          title="关闭（Esc）"
          @mousedown.prevent="close"
        >
          <AppIcon icon="close-line" :size="15" />
        </button>
      </div>

      <template v-if="phase === 'pick'">
        <div class="ai-action-preview" :title="previewText">
          {{ previewText || '没有可预览的内容' }}
        </div>
        <div class="ai-action-meta">
          <span>{{ requestMeta }}</span>
          <span v-if="promptInfo.truncated" class="ai-action-warn">超出部分已截断</span>
        </div>

        <div v-if="actions.length > 0" class="ai-action-list">
          <button
            v-for="(action, i) in actions"
            :key="action.id"
            type="button"
            class="ai-action-item"
            :class="{ active: i === activeIndex }"
            @mouseenter="activeIndex = i"
            @mousedown.prevent="choose(action)"
          >
            <span class="ai-action-icon"><AppIcon :icon="action.icon" :size="16" /></span>
            <span class="ai-action-label">{{ action.label }}</span>
            <span class="ai-action-hint">{{ action.hint }}</span>
            <kbd v-if="i < 9">{{ i + 1 }}</kbd>
          </button>
        </div>
        <div v-else class="ai-action-empty">
          这段内容没有可用的 AI 动作。文本/图片 OCR 为空时不会显示动作。
        </div>

        <div class="ai-action-foot">↑↓ 选择 · ↵ 执行 · esc 关闭</div>
      </template>

      <template v-else-if="phase === 'running'">
        <div class="ai-action-running">
          <span class="ai-action-spinner" aria-hidden="true"></span>
          <div>
            <div class="ai-action-running-title">{{ selectedAction?.label || 'AI' }} 处理中…</div>
            <div class="ai-action-running-desc">{{ requestMeta }}</div>
          </div>
        </div>
        <div v-if="resultText" ref="streamScrollRef" class="ai-action-result-scroll">
          <AIMarkdown :content="resultText" />
        </div>
        <div class="ai-action-actions">
          <button type="button" class="ai-action-btn ghost" @mousedown.prevent="stopRun">
            停止生成
          </button>
        </div>
      </template>

      <template v-else-if="phase === 'result'">
        <div class="ai-action-result-head">
          <span class="ai-action-result-title">{{ selectedAction?.label || 'AI 结果' }}</span>
          <span class="ai-action-result-meta">{{ resultMetaText }}</span>
        </div>
        <div class="ai-action-result-scroll">
          <AIMarkdown :content="resultText" />
        </div>
        <div v-if="notice" class="ai-action-notice">{{ notice }}</div>
        <div class="ai-action-actions">
          <button type="button" class="ai-action-btn primary" @mousedown.prevent="copyResult">
            <AppIcon icon="file-copy-line" :size="14" /> 复制
          </button>
          <button type="button" class="ai-action-btn" @mousedown.prevent="saveNote">
            <AppIcon icon="save-3-line" :size="14" /> 存笔记
          </button>
          <button
            type="button"
            class="ai-action-btn ai-action-reminder"
            @mousedown.prevent="createReminder"
          >
            <AppIcon icon="alarm-line" :size="14" /> 建提醒
          </button>
          <button
            v-if="allowInsert"
            type="button"
            class="ai-action-btn"
            @mousedown.prevent="insertResult"
          >
            <AppIcon icon="insert-row-bottom" :size="14" /> 插入
          </button>
          <button type="button" class="ai-action-btn" @mousedown.prevent="askAI">
            <AppIcon icon="send-plane-line" :size="14" /> 继续问 AI
          </button>
          <button type="button" class="ai-action-btn ghost" @mousedown.prevent="backToPick">
            换动作
          </button>
        </div>
      </template>

      <template v-else>
        <div class="ai-action-error">
          <div class="ai-action-error-title">这次没跑通</div>
          <div class="ai-action-error-text">{{ errorText }}</div>
          <div v-if="resultText" class="ai-action-result-scroll">
            <AIMarkdown :content="resultText" />
          </div>
          <div class="ai-action-actions">
            <button type="button" class="ai-action-btn primary" @mousedown.prevent="retry">
              重试
            </button>
            <button type="button" class="ai-action-btn ghost" @mousedown.prevent="backToPick">
              换动作
            </button>
            <button type="button" class="ai-action-btn ghost" @mousedown.prevent="openSettings">
              AI 设置
            </button>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import AppIcon from '@components/AppIcon.vue'
import type { AIConfig, AIChatMessage } from '@shared/ai'
import { isLocalAiBaseUrl } from '@shared/ai'
import {
  AI_ACTION_SYSTEM_SUFFIX,
  availableActionsForContext,
  buildAIActionPrompt,
  contextLabel,
  contextPreview,
  type AIActionDef,
  type AIRunActionResult,
  type AIContext
} from '@shared/aiActions'
import AIMarkdown from './AIMarkdown.vue'

type Phase = 'pick' | 'running' | 'result' | 'error'

const props = withDefaults(
  defineProps<{
    visible: boolean
    context: AIContext | null
    title?: string
    /** 打开后自动执行的动作（笔记页“AI 总结”按钮用） */
    initialActionId?: string | null
    autoRun?: boolean
    allowInsert?: boolean
  }>(),
  {
    title: 'Quick AI',
    initialActionId: null,
    autoRun: false,
    allowInsert: false
  }
)

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'ask-ai', text: string): void
  (e: 'insert', text: string): void
}>()

const phase = ref<Phase>('pick')
const activeIndex = ref(0)
const selectedActionId = ref('')
const resultText = ref('')
const resultMeta = ref<AIRunActionResult | null>(null)
const errorText = ref('')
const notice = ref('')
const config = ref<AIConfig | null>(null)
const panelRef = ref<HTMLElement | null>(null)
const streamScrollRef = ref<HTMLElement | null>(null)
/** 当前动作的独立流 ID：与聊天页共用一个通道，但互不串流 */
const streamId = ref('')
let streamSeq = 0
let streamStartedAt = 0
let stopRequested = false
let unregisterStream: (() => void) | null = null

const actions = computed(() =>
  availableActionsForContext(props.context, config.value?.customActions ?? [])
)
const activeAction = computed<AIActionDef | null>(() => actions.value[activeIndex.value] ?? null)
const selectedAction = computed<AIActionDef | null>(
  () => actions.value.find((item) => item.id === selectedActionId.value) ?? null
)
const previewText = computed(() => contextPreview(props.context))
const contextLabelText = computed(() => contextLabel(props.context))

const promptInfo = computed(() =>
  buildAIActionPrompt(
    activeAction.value?.id ?? '',
    props.context,
    config.value?.customActions ?? []
  )
)

const modelMeta = computed(() => {
  const model = config.value?.model?.trim() || '未配置模型'
  const local = config.value ? isLocalAiBaseUrl(config.value.baseUrl) : false
  return `${model} · ${local ? '本地' : '远程'}`
})

const requestMeta = computed(() => {
  const chars = promptInfo.value.ok ? promptInfo.value.chars : 0
  return `${modelMeta.value} · 约 ${chars} 字`
})

const resultMetaText = computed(() => {
  const meta = resultMeta.value
  if (!meta) return ''
  const local = meta.local === undefined ? '' : meta.local ? '本地' : '远程'
  const elapsed = meta.elapsedMs ? `${(meta.elapsedMs / 1000).toFixed(1)}s` : ''
  return [meta.model ?? config.value?.model ?? 'AI', local, elapsed].filter(Boolean).join(' · ')
})

async function loadConfig(): Promise<void> {
  try {
    config.value = await window.api.ai.getConfig()
  } catch {
    config.value = null
  }
}

function reset(): void {
  phase.value = 'pick'
  activeIndex.value = 0
  selectedActionId.value = ''
  resultText.value = ''
  resultMeta.value = null
  errorText.value = ''
  notice.value = ''
  streamId.value = ''
  stopRequested = false
}

function close(): void {
  if (phase.value === 'running') return
  emit('close')
}

function onOverlay(): void {
  close()
}

function choose(action: AIActionDef): void {
  if (phase.value === 'running') return
  if (action.output === 'chat') {
    const built = buildAIActionPrompt(action.id, props.context, config.value?.customActions ?? [])
    emit('ask-ai', built.ok ? built.prompt : previewText.value)
    close()
    return
  }
  void run(action.id)
}

function scrollStream(): void {
  void nextTick(() => {
    const el = streamScrollRef.value
    if (el) el.scrollTop = el.scrollHeight
  })
}

function streamMeta(text: string, chars: number): AIRunActionResult {
  const meta: AIRunActionResult = {
    ok: true,
    text,
    elapsedMs: streamStartedAt ? Date.now() - streamStartedAt : 0,
    promptChars: chars
  }
  if (config.value?.model) meta.model = config.value.model
  if (config.value) meta.local = isLocalAiBaseUrl(config.value.baseUrl)
  return meta
}

async function run(actionId: string): Promise<void> {
  const index = actions.value.findIndex((item) => item.id === actionId)
  const action = index >= 0 ? actions.value[index] : undefined
  if (!action || !props.context || phase.value === 'running') return
  if (!config.value) await loadConfig()
  const built = buildAIActionPrompt(action.id, props.context, config.value?.customActions ?? [])
  if (!built.ok) {
    errorText.value = built.error ?? '这个动作不适用于当前内容'
    phase.value = 'error'
    return
  }
  activeIndex.value = index
  selectedActionId.value = action.id
  phase.value = 'running'
  resultText.value = ''
  resultMeta.value = null
  errorText.value = ''
  notice.value = ''
  stopRequested = false
  streamSeq += 1
  streamId.value = `ai-action-${Date.now()}-${streamSeq}`
  streamStartedAt = Date.now()

  const system = `${config.value?.systemPrompt ?? ''}\n\n${AI_ACTION_SYSTEM_SUFFIX}`.trim()
  const messages: AIChatMessage[] = [
    { role: 'system', content: system },
    { role: 'user', content: built.prompt }
  ]

  try {
    const res = await window.api.ai.chat(streamId.value, messages)
    if (stopRequested) return
    const text = (res.ok && res.text ? res.text : resultText.value).trim()
    if (!res.ok || !text) {
      errorText.value = res.error ?? '模型没有返回内容'
      phase.value = 'error'
      return
    }
    resultText.value = text
    resultMeta.value = streamMeta(text, built.chars)
    phase.value = 'result'
    if (action.output === 'copy') await copyResult()
    if (action.output === 'note') await saveNote()
    if (action.output === 'reminder') await createReminder()
  } catch (error) {
    if (stopRequested) return
    errorText.value = error instanceof Error ? error.message : String(error)
    phase.value = 'error'
  }
}

/** 停止当前动作：保留已生成的部分文本，并通知主进程中止请求 */
function stopRun(): void {
  if (phase.value !== 'running') return
  stopRequested = true
  void window.api.ai.stop(streamId.value)
  const text = resultText.value.trim()
  if (text) {
    resultText.value = text
    resultMeta.value = streamMeta(text, promptInfo.value.ok ? promptInfo.value.chars : 0)
    phase.value = 'result'
    notice.value = '已停止生成，可复制已生成的部分'
  } else {
    errorText.value = '已停止生成'
    phase.value = 'error'
  }
}

async function copyResult(): Promise<void> {
  if (!resultText.value) return
  try {
    await navigator.clipboard.writeText(resultText.value)
    notice.value = '已复制到剪贴板'
  } catch {
    notice.value = '复制失败，请手动选中结果复制'
  }
}

function noteTitle(): string {
  const action = selectedAction.value?.label ?? 'AI'
  const now = new Date()
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${action} · ${now.getMonth() + 1}-${now.getDate()} ${pad(now.getHours())}:${pad(now.getMinutes())}`
}

async function saveNote(): Promise<void> {
  if (!resultText.value) return
  try {
    await window.api.notes.create({ title: noteTitle(), content: resultText.value })
    notice.value = '已保存到笔记'
  } catch (error) {
    notice.value = `保存失败：${error instanceof Error ? error.message : String(error)}`
  }
}

/** 把 AI 结果落成提醒：标题取第一行，正文放备注；时间留给用户在提醒页补 */
async function createReminder(): Promise<void> {
  const text = resultText.value.trim()
  if (!text) return
  const firstLine = text
    .split('\n')
    .map((line) =>
      line
        .replace(/^[#>*\-\s]+/, '')
        .replace(/[*_`]+$/, '')
        .trim()
    )
    .find(Boolean)
  const title = (firstLine ?? 'AI 结果提醒').slice(0, 80)
  try {
    await window.api.reminders.create({ title, notes: text })
    notice.value = '已创建提醒（未设截止时间，可在提醒页补充）'
  } catch (error) {
    notice.value = `创建提醒失败：${error instanceof Error ? error.message : String(error)}`
  }
}

function insertResult(): void {
  if (!resultText.value) return
  emit('insert', resultText.value)
  close()
}

function askAI(): void {
  if (!resultText.value) return
  emit('ask-ai', resultText.value)
  close()
}

function backToPick(): void {
  phase.value = 'pick'
  selectedActionId.value = ''
  errorText.value = ''
  notice.value = ''
  resultText.value = ''
  resultMeta.value = null
  activeIndex.value = 0
}

function retry(): void {
  if (selectedActionId.value) void run(selectedActionId.value)
}

function openSettings(): void {
  close()
  void window.api.launcher.openModule('settings', '/settings')
}

function onKeydown(e: KeyboardEvent): void {
  if (!props.visible) return
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    close()
    return
  }
  if (phase.value === 'result' && (e.metaKey || e.ctrlKey) && (e.key === 'c' || e.key === 'C')) {
    e.preventDefault()
    e.stopPropagation()
    void copyResult()
    return
  }
  if (phase.value !== 'pick') return
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (actions.value.length === 0) return
    e.preventDefault()
    e.stopPropagation()
    const dir = e.key === 'ArrowDown' ? 1 : -1
    activeIndex.value = (activeIndex.value + dir + actions.value.length) % actions.value.length
    return
  }
  if (e.key === 'Enter') {
    e.preventDefault()
    e.stopPropagation()
    const action = actions.value[activeIndex.value]
    if (action) choose(action)
    return
  }
  const n = Number.parseInt(e.key, 10)
  if (n >= 1 && n <= Math.min(actions.value.length, 9)) {
    e.preventDefault()
    e.stopPropagation()
    const action = actions.value[n - 1]
    if (action) choose(action)
  }
}

function onVisibility(on: boolean): void {
  if (on) {
    reset()
    void loadConfig()
    if (props.autoRun && props.initialActionId) {
      void nextTick(() => run(props.initialActionId as string))
    }
    window.addEventListener('keydown', onKeydown, { capture: true })
    // 把焦点从底层输入框拿走：否则面板打开时打字仍会改到背后的笔记/搜索框
    void nextTick(() => panelRef.value?.focus())
  } else {
    // 页面被切走/面板被父级收起时，不能让请求继续在后台烧钱
    if (phase.value === 'running') {
      stopRequested = true
      void window.api.ai.stop(streamId.value)
    }
    window.removeEventListener('keydown', onKeydown, { capture: true })
  }
}

watch(() => props.visible, onVisibility, { immediate: true })
watch(
  () => props.context,
  () => {
    // 运行中不改面板状态：否则旧请求的结果会落到新上下文的面板上
    if (props.visible && phase.value !== 'running') reset()
  }
)

onMounted(() => {
  unregisterStream = window.api.ai.onStreamChunk((payload) => {
    if (!props.visible || payload.sessionId !== streamId.value) return
    if (stopRequested) return
    if (payload.stopped) return
    if (payload.error) return
    if (payload.delta) {
      resultText.value += payload.delta
      scrollStream()
    }
  })
})

onBeforeUnmount(() => {
  if (phase.value === 'running') {
    stopRequested = true
    void window.api.ai.stop(streamId.value)
  }
  unregisterStream?.()
  window.removeEventListener('keydown', onKeydown, { capture: true })
})
</script>

<style scoped>
.ai-action-overlay {
  /* 胶囊页/列表页都可能有自己的 overflow 容器；固定到窗口才能稳定盖住整页 */
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px;
  box-sizing: border-box;
  background: rgba(0, 0, 0, 0.28);
  backdrop-filter: blur(4px);
}

.ai-action-panel {
  width: min(520px, calc(100% - 24px));
  max-height: min(520px, calc(100% - 24px));
  display: flex;
  flex-direction: column;
  padding: 14px;
  border: 1px solid var(--launcher-border);
  border-radius: 13px;
  background: var(--launcher-bg-elevated);
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.26);
  box-sizing: border-box;
  outline: none;
}

.ai-action-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 10px;
}

.ai-action-heading {
  min-width: 0;
}

.ai-action-title {
  font-size: 13px;
  font-weight: 650;
  color: var(--launcher-text);
}

.ai-action-context {
  margin-top: 3px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  color: var(--launcher-text-muted);
}

.ai-action-close {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--launcher-text-muted);
  cursor: pointer;
}

.ai-action-close:hover:not(:disabled) {
  background: var(--launcher-selected-bg);
  color: var(--launcher-text);
}

.ai-action-close:disabled {
  opacity: 0.35;
  cursor: default;
}

.ai-action-preview {
  padding: 8px 10px;
  border: 1px solid var(--launcher-hairline);
  border-radius: 8px;
  background: var(--launcher-bg);
  color: var(--launcher-text-dim);
  font-size: 11px;
  line-height: 1.5;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ai-action-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 2px 8px;
  font-size: 10px;
  color: var(--launcher-text-faint);
}

.ai-action-warn {
  color: var(--launcher-accent);
}

.ai-action-list {
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.ai-action-item {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  padding: 8px 9px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--launcher-text-dim);
  text-align: left;
  cursor: pointer;
}

.ai-action-item.active {
  border-color: var(--launcher-border);
  background: var(--launcher-selected-bg);
  color: var(--launcher-text);
}

.ai-action-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  flex-shrink: 0;
  color: var(--launcher-accent);
}

.ai-action-label {
  flex-shrink: 0;
  font-size: 12px;
  font-weight: 600;
}

.ai-action-hint {
  min-width: 0;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  color: var(--launcher-text-muted);
}

.ai-action-item kbd {
  flex-shrink: 0;
  font-family: inherit;
  font-size: 10px;
  color: var(--launcher-text-muted);
  border: 1px solid var(--launcher-border);
  border-radius: 4px;
  padding: 1px 5px;
}

.ai-action-empty {
  padding: 18px 8px;
  color: var(--launcher-text-muted);
  font-size: 12px;
  text-align: center;
}

.ai-action-foot {
  padding-top: 9px;
  font-size: 10px;
  color: var(--launcher-text-faint);
  text-align: center;
}

.ai-action-running {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 24px 8px 26px;
  color: var(--launcher-text-dim);
}

.ai-action-spinner {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  border: 2px solid var(--launcher-border);
  border-top-color: var(--launcher-accent);
  border-radius: 50%;
  animation: ai-action-spin 0.8s linear infinite;
}

@keyframes ai-action-spin {
  to {
    transform: rotate(360deg);
  }
}

.ai-action-running-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--launcher-text);
}

.ai-action-running-desc {
  margin-top: 3px;
  font-size: 10px;
  color: var(--launcher-text-faint);
}

.ai-action-result-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 0 2px 8px;
}

.ai-action-result-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--launcher-text);
}

.ai-action-result-meta {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 10px;
  color: var(--launcher-text-faint);
}

.ai-action-result-scroll {
  flex: 1;
  min-height: 80px;
  overflow-y: auto;
  padding: 2px 4px 8px 2px;
}

.ai-action-notice {
  padding: 5px 8px 7px;
  font-size: 10px;
  color: var(--launcher-accent);
}

.ai-action-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding-top: 8px;
  border-top: 1px solid var(--launcher-hairline);
}

.ai-action-reminder {
  color: var(--launcher-accent);
}

.ai-action-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 9px;
  border: 1px solid var(--launcher-border);
  border-radius: 6px;
  background: transparent;
  color: var(--launcher-text-dim);
  font-size: 11px;
  cursor: pointer;
}

.ai-action-btn:hover {
  background: var(--launcher-selected-bg);
  color: var(--launcher-text);
}

.ai-action-btn.primary {
  border-color: var(--launcher-accent-strong);
  background: var(--launcher-accent-soft);
  color: var(--launcher-accent);
}

.ai-action-btn.ghost {
  border-color: transparent;
  color: var(--launcher-text-muted);
}

.ai-action-error {
  padding: 12px 4px 4px;
}

.ai-action-error-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--launcher-text);
}

.ai-action-error-text {
  margin: 5px 0 2px;
  font-size: 11px;
  line-height: 1.5;
  color: var(--launcher-text-muted);
  white-space: pre-wrap;
}
</style>
