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
        <div v-if="extracted && extracted.sources.length > 0" class="ai-action-sources">
          <span
            v-for="(source, i) in extracted.sources"
            :key="`${source.kind}-${i}`"
            class="ai-action-source"
            :title="source.detail || source.label"
          >
            {{ source.label }}
          </span>
          <span v-if="!extracted.hasBody" class="ai-action-warn">仅元数据</span>
        </div>
        <div v-if="extracted?.note" class="ai-action-note">{{ extracted.note }}</div>
        <label v-if="extracted?.truncated" class="ai-action-full">
          <input v-model="sendFull" type="checkbox" @change="loadExtraction" />
          发送全文（{{ extracted.originalChars }} 字，会超过默认 3000 字上限）
        </label>
        <details v-if="extracted?.text" class="ai-action-content">
          <summary>查看将发送的内容（前 500 字）</summary>
          <pre>{{ extracted.text.slice(0, 500) }}</pre>
        </details>

        <input
          v-model="actionQuery"
          class="ai-action-filter"
          type="text"
          placeholder="搜索动作…"
          spellcheck="false"
        />

        <div v-if="filteredActions.length > 0" class="ai-action-list">
          <template v-for="group in groupedActions" :key="group.group">
            <div class="ai-action-group">{{ group.label }}</div>
            <button
              v-for="item in group.items"
              :key="item.action.id"
              type="button"
              class="ai-action-item"
              :class="{ active: item.index === activeIndex }"
              @mouseenter="activeIndex = item.index"
              @mousedown.prevent="choose(item.action)"
            >
              <span class="ai-action-icon">
                <AppIcon :icon="item.action.icon" :size="16" />
              </span>
              <span class="ai-action-label">{{ item.action.label }}</span>
              <span class="ai-action-hint">{{ item.action.hint }}</span>
              <kbd v-if="item.index < 9">{{ item.index + 1 }}</kbd>
            </button>
          </template>
        </div>
        <div v-else class="ai-action-empty">
          没有匹配的动作。换个关键词，或清空搜索看全部。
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
        <div v-if="extracted && extracted.sources.length > 0" class="ai-action-result-sources">
          <span>来源</span>
          <span
            v-for="(source, i) in extracted.sources"
            :key="`result-source-${i}`"
            class="ai-action-source"
            :title="source.detail || source.label"
          >
            {{ source.label }}
          </span>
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
  AI_ACTION_GROUP_LABELS,
  AI_ACTION_GROUP_ORDER,
  AI_ACTION_SYSTEM_SUFFIX,
  availableActionsForContext,
  buildAIActionPromptFor,
  contextLabel,
  contextPreview,
  contextPrimaryPath,
  type AIActionDef,
  type AIRunActionResult,
  type AIContext
} from '@shared/aiActions'
import type { PluginContextActionDef } from '@shared/plugin-protocol'
import type { ExtractedContext } from '@shared/aiContext'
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
/** WP2-01：动作搜索词；只在 pick 阶段生效 */
const actionQuery = ref('')
const selectedActionId = ref('')
const resultText = ref('')
const resultMeta = ref<AIRunActionResult | null>(null)
const errorText = ref('')
const notice = ref('')
const config = ref<AIConfig | null>(null)
/** WP2-03：插件声明的上下文动作（主进程已按启用 + ai.run 权限过滤） */
const pluginActions = ref<PluginContextActionDef[]>([])
/** WP3-01：主进程提取后的真实正文（文件/网页/OCR），预览与发送同源 */
const extracted = ref<ExtractedContext | null>(null)
const extracting = ref(false)
/** WP3：用户主动“发送全文”，默认关闭（3000 字上限） */
const sendFull = ref(false)
let extractSeq = 0
const panelRef = ref<HTMLElement | null>(null)
const streamScrollRef = ref<HTMLElement | null>(null)
/** 当前动作的独立流 ID：与聊天页共用一个通道，但互不串流 */
const streamId = ref('')
let streamSeq = 0
let streamStartedAt = 0
let stopRequested = false
let unregisterStream: (() => void) | null = null

const actions = computed(() =>
  availableActionsForContext(
    props.context,
    config.value?.customActions ?? [],
    pluginActions.value
  )
)
const filteredActions = computed(() => {
  const q = actionQuery.value.trim().toLowerCase()
  if (!q) return actions.value
  return actions.value.filter((action) =>
    `${action.label} ${action.hint} ${AI_ACTION_GROUP_LABELS[action.group]}`
      .toLowerCase()
      .includes(q)
  )
})
/** 分组后的动作；`index` 是过滤列表里的全局序号，键盘 1-9 与 ↑↓ 都认它 */
const groupedActions = computed(() =>
  AI_ACTION_GROUP_ORDER.map((group) => ({
    group,
    label: AI_ACTION_GROUP_LABELS[group],
    items: filteredActions.value
      .map((action, index) => ({ action, index }))
      .filter((item) => item.action.group === group)
  })).filter((group) => group.items.length > 0)
)
const activeAction = computed<AIActionDef | null>(
  () => filteredActions.value[activeIndex.value] ?? null
)
const selectedAction = computed<AIActionDef | null>(
  () => actions.value.find((item) => item.id === selectedActionId.value) ?? null
)
const previewText = computed(() => contextPreview(props.context))
const contextLabelText = computed(() => contextLabel(props.context))

const promptInfo = computed(() => {
  const action = activeAction.value
  if (!action) return { ok: false, prompt: '', chars: 0, truncated: false }
  return buildAIActionPromptFor(
    action,
    props.context,
    config.value?.customActions ?? [],
    extracted.value ?? undefined,
    sendFull.value ? 200_000 : undefined
  )
})

const modelMeta = computed(() => {
  const model = config.value?.model?.trim() || '未配置模型'
  const local = config.value ? isLocalAiBaseUrl(config.value.baseUrl) : false
  return `${model} · ${local ? '本地' : '远程'}`
})

const requestMeta = computed(() => {
  const chars = promptInfo.value.ok ? promptInfo.value.chars : 0
  const provider = config.value?.provider
  const pieces = [modelMeta.value]
  if (provider) pieces.push(provider)
  if (extracting.value) pieces.push('正在读取内容…')
  else {
    if (extracted.value?.truncated) pieces.push('已截断')
    pieces.push(`约 ${chars} 字`)
  }
  return pieces.join(' · ')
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

async function loadPluginActions(): Promise<void> {
  try {
    pluginActions.value = await window.api.launcher.contextActionsList()
  } catch {
    pluginActions.value = []
  }
}

async function loadExtraction(): Promise<void> {
  const seq = ++extractSeq
  extracted.value = null
  const context = props.context
  if (!context) return
  extracting.value = true
  try {
    const result = await window.api.ai.extractContext(
      context,
      sendFull.value ? 200_000 : undefined
    )
    if (seq === extractSeq) extracted.value = result
  } catch {
    if (seq === extractSeq) extracted.value = null
  } finally {
    if (seq === extractSeq) extracting.value = false
  }
}

function reset(): void {
  phase.value = 'pick'
  activeIndex.value = 0
  actionQuery.value = ''
  sendFull.value = false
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

/** WP2-01：系统动作直接走宿主能力，不调用模型 */
async function runSystemAction(action: AIActionDef): Promise<void> {
  const path = contextPrimaryPath(props.context)
  if (!path) {
    notice.value = '当前上下文没有可操作的路径'
    return
  }
  try {
    if (action.systemAction === 'copy-path') {
      await navigator.clipboard.writeText(path)
      notice.value = '已复制路径'
      return
    }
    const ok =
      action.systemAction === 'reveal'
        ? await window.api.system.showItemInFolder(path)
        : await window.api.system.openPath(path)
    notice.value = ok ? (action.systemAction === 'reveal' ? '已在文件夹中定位' : '已打开') : '操作被拒绝：路径不存在或不可打开'
  } catch (error) {
    notice.value = `操作失败：${error instanceof Error ? error.message : String(error)}`
  }
}

function choose(action: AIActionDef): void {
  if (phase.value === 'running') return
  if (action.kind === 'system') {
    void runSystemAction(action)
    return
  }
  if (action.output === 'chat') {
    const built = buildAIActionPromptFor(
      action,
      props.context,
      config.value?.customActions ?? [],
      extracted.value ?? undefined,
      sendFull.value ? 200_000 : undefined
    )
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
  const index = filteredActions.value.findIndex((item) => item.id === actionId)
  const action = index >= 0 ? filteredActions.value[index] : undefined
  if (!action || !props.context || phase.value === 'running') return
  if (!config.value) await loadConfig()

  // WP2-03：插件动作执行前先过权限 + 限流；拒绝时不发任何内容
  if (action.source === 'plugin' && action.pluginId && action.pluginActionId) {
    const auth = await window.api.launcher.contextActionsAuthorize(
      action.pluginId,
      action.pluginActionId
    )
    if (!auth.ok) {
      errorText.value =
        auth.error === 'permission'
          ? '这个插件没有声明 ai.run 权限，动作已被拒绝'
          : auth.error === 'rate-limit'
            ? '插件动作触发太频繁（每个插件每分钟最多 8 次），请稍后再试'
            : auth.error === 'disabled'
              ? '插件已停用，动作不可用'
              : '插件动作不存在或已被移除'
      phase.value = 'error'
      return
    }
  }

  const built = buildAIActionPromptFor(
    action,
    props.context,
    config.value?.customActions ?? [],
    extracted.value ?? undefined,
    sendFull.value ? 200_000 : undefined
  )
  if (!built.ok) {
    errorText.value = built.error ?? '这个动作不适用于当前内容'
    phase.value = 'error'
    return
  }
  activeIndex.value = index
  selectedActionId.value = action.id
  phase.value = 'running'
  void window.api.metrics
    ?.record('context_action_opened', { source: props.context.kind })
    .catch(() => undefined)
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
  const record = (ok: boolean): void => {
    // 只记动作 id / 分组 / 成功与否，不记正文（WP8-01）
    void window.api.metrics
      ?.record('action_completed', { action: action.id.slice(0, 80), group: action.group, ok })
      .catch(() => undefined)
    void window.api.metrics
      ?.record('context_action_completed', { source: action.source ?? 'builtin', ok })
      .catch(() => undefined)
  }

  try {
    const res = await window.api.ai.chat(streamId.value, messages)
    if (stopRequested) return
    const text = (res.ok && res.text ? res.text : resultText.value).trim()
    if (!res.ok || !text) {
      errorText.value = res.error ?? '模型没有返回内容'
      phase.value = 'error'
      record(false)
      return
    }
    resultText.value = text
    resultMeta.value = streamMeta(text, built.chars)
    phase.value = 'result'
    record(true)
    if (action.output === 'copy') await copyResult()
    if (action.output === 'note') await saveNote()
    if (action.output === 'reminder') await createReminder()
  } catch (error) {
    if (stopRequested) return
    errorText.value = error instanceof Error ? error.message : String(error)
    phase.value = 'error'
    record(false)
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
    if (filteredActions.value.length === 0) return
    e.preventDefault()
    e.stopPropagation()
    const dir = e.key === 'ArrowDown' ? 1 : -1
    activeIndex.value =
      (activeIndex.value + dir + filteredActions.value.length) % filteredActions.value.length
    return
  }
  if (e.key === 'Enter') {
    e.preventDefault()
    e.stopPropagation()
    const action = filteredActions.value[activeIndex.value]
    if (action) choose(action)
    return
  }
  // 搜索框里打数字是输入，不是快捷键
  if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return
  const n = Number.parseInt(e.key, 10)
  if (n >= 1 && n <= Math.min(filteredActions.value.length, 9)) {
    e.preventDefault()
    e.stopPropagation()
    const action = filteredActions.value[n - 1]
    if (action) choose(action)
  }
}

function onVisibility(on: boolean): void {
  if (on) {
    reset()
    void loadConfig()
    // 每次打开重拉：刚装的插件不用重启胶囊就能出现在「插件」分组
    void loadPluginActions()
    void loadExtraction()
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
watch(actionQuery, () => {
  activeIndex.value = 0
})
watch(
  () => props.context,
  () => {
    // 运行中不改面板状态：否则旧请求的结果会落到新上下文的面板上
    if (props.visible && phase.value !== 'running') reset()
    if (props.visible) void loadExtraction()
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

<style scoped src="./AIActionPanel.css"></style>
