<script setup lang="ts">
/**
 * 设置 · AI 配置分区（C3 后续，2026-12-02 自 SettingsView.vue 抽出）
 *
 * 自管读取/保存：设置页只负责渲染这一节，不再替它背状态。
 */
import { computed, onMounted, ref } from 'vue'
import AppIcon from '@components/AppIcon.vue'
import {
  AI_MAX_CONTEXT_CHARS,
  AI_PROVIDERS,
  AI_REASONING_EFFORT_OPTIONS,
  AI_THINKING_OPTIONS,
  DEEPSEEK_BASE_URL,
  DEEPSEEK_DEFAULT_MODEL,
  DEEPSEEK_MAX_OUTPUT_TOKENS,
  DEEPSEEK_MODEL_OPTIONS,
  DEFAULT_AI_CONFIG,
  DEFAULT_AI_SYSTEM_PROMPT,
  LEGACY_AI_SYSTEM_PROMPT,
  findProvider,
  isLocalAiBaseUrl,
  modelCapabilities,
  type AIModelCapabilities,
  type AIProviderPreset,
  type AIReasoningEffort,
  type AIThinkingMode
} from '@shared/ai'
import { toPlainCustomActions, type AICustomAction } from '@shared/aiActions'
import AIActionsSection from './AIActionsSection.vue'
import UButton from '@components/ui/UButton.vue'
import UInput from '@components/ui/UInput.vue'
import UOptionPills from '@components/ui/UOptionPills.vue'
import USlider from '@components/ui/USlider.vue'
import USwitch from '@components/ui/USwitch.vue'
import UTextarea from '@components/ui/UTextarea.vue'

const aiEnabled = ref(false)
const aiProvider = ref<AIProviderPreset['id']>('deepseek')
const aiApiKey = ref('')
// 脱敏回传（B40）：本机是否已存 Key（口令框占位提示用；留空保存 = 保持原值）
const aiHasStoredKey = ref(false)
const aiBaseUrl = ref(DEEPSEEK_BASE_URL)
const aiModel = ref(DEEPSEEK_DEFAULT_MODEL)
const aiSystemPrompt = ref(DEFAULT_AI_SYSTEM_PROMPT)
const aiTemperature = ref(0.7)
const aiMaxTokens = ref(8192)
const aiContextChars = ref(0)
const aiThinking = ref<AIThinkingMode>('disabled')
const aiReasoningEffort = ref<AIReasoningEffort>('high')
// 能力标记（WP1-02）：只用于路由，不自动探测；默认取 provider 的保守值
const aiCapTools = ref(true)
const aiCapVision = ref(false)
const aiCapEmbedding = ref(false)
const aiContextWindow = ref<number | ''>(1_000_000)
const aiSaving = ref(false)
const aiSaveMsg = ref('')
/** 当前 provider 探测到的模型清单 */
const aiModels = ref<string[]>([])
const aiProbing = ref(false)
const aiProbeMsg = ref('')
const customActions = ref<AICustomAction[]>([])

const currentProvider = computed(() => findProvider(aiProvider.value))
const isDeepSeek = computed(() => aiProvider.value === 'deepseek')
/**
 * 是否需要 Key：内置本地 provider 明确不需要；custom 由地址是否本机决定；
 * 其余远程 provider 一律要。
 */
const providerNeedsKey = computed(() => {
  if (aiProvider.value === 'custom') return !isLocalAiBaseUrl(aiBaseUrl.value)
  return currentProvider.value?.keyRequired !== false
})
const modelHelp = computed(() =>
  isDeepSeek.value
    ? DEEPSEEK_MODEL_OPTIONS.map((item) => `${item.value}（${item.label}）`).join('；')
    : '点「探测端点」拉取模型清单，或手填模型名'
)

function clampMaxTokens(value: unknown): number {
  const n = Math.trunc(Number(value))
  if (!Number.isFinite(n)) return DEFAULT_AI_CONFIG.maxTokens
  return Math.min(DEEPSEEK_MAX_OUTPUT_TOKENS, Math.max(1, n))
}

function clampContextChars(value: unknown): number {
  const n = Math.trunc(Number(value))
  if (!Number.isFinite(n)) return DEFAULT_AI_CONFIG.contextChars
  return Math.min(AI_MAX_CONTEXT_CHARS, Math.max(0, n))
}

/** 能力标记：provider 保守默认 + 已保存的用户覆盖 */
function applyCapabilities(provider: AIProviderPreset['id'], caps?: AIModelCapabilities): void {
  const effective = modelCapabilities(
    caps === undefined ? { provider } : { provider, capabilities: caps }
  )
  aiCapTools.value = effective.tools === true
  aiCapVision.value = effective.vision === true
  aiCapEmbedding.value = effective.embedding === true
  aiContextWindow.value = effective.contextWindow ?? ''
}

function changeProvider(id: string): void {
  const provider = findProvider(id)
  if (!provider || provider.id === aiProvider.value) return
  aiProvider.value = provider.id
  // custom 的 baseUrl/model 为空：保留用户当前值，方便在现有地址上改；
  // 其余 provider 用官方默认值填好，用户仍可再改。
  if (provider.baseUrl) aiBaseUrl.value = provider.baseUrl
  if (provider.model) aiModel.value = provider.model
  applyCapabilities(provider.id)
  aiModels.value = []
  aiProbeMsg.value = ''
}

async function probeModels(): Promise<void> {
  aiProbing.value = true
  aiProbeMsg.value = ''
  aiModels.value = []
  try {
    // 探测的是**已保存**的配置，所以未保存的改动要先落盘；
    // 落盘失败就别拿旧配置去探测，否则报错会指向错误地址。
    const saved = await saveAIConfig()
    if (!saved) {
      aiProbeMsg.value = `连不上：${aiSaveMsg.value}`
      return
    }
    const res = await window.api.ai.listModels()
    aiModels.value = res.models
    aiProbeMsg.value = res.ok
      ? `连上了，${res.models.length} 个模型（${res.url ?? ''}）`
      : `连不上：${res.error ?? '未知错误'}`
  } catch (error) {
    aiProbeMsg.value = `连不上：${(error as Error).message}`
  } finally {
    aiProbing.value = false
  }
}

async function loadAIConfig(): Promise<void> {
  try {
    const cfg = (await window.api.ai.getConfig()) as {
      enabled: boolean
      apiKey: string
      hasApiKey?: boolean
      baseUrl: string
      model: string
      systemPrompt: string
      temperature: number
      maxTokens?: number
      contextChars?: number
      thinking?: AIThinkingMode
      reasoningEffort?: AIReasoningEffort
      provider?: string
      capabilities?: AIModelCapabilities
      customActions?: AICustomAction[]
    }
    // provider 已由主进程按 baseUrl 做过旧配置纠正；这里只做防御性回退，
    // 不再把非 DeepSeek 的配置强行拉回 DeepSeek。
    const savedProvider =
      cfg.provider && findProvider(cfg.provider)
        ? (cfg.provider as AIProviderPreset['id'])
        : ('deepseek' as const)
    const provider = findProvider(savedProvider)
    aiProvider.value = savedProvider
    aiEnabled.value = cfg.enabled
    aiApiKey.value = cfg.apiKey
    aiHasStoredKey.value = !!cfg.hasApiKey
    aiBaseUrl.value = cfg.baseUrl || provider?.baseUrl || ''
    aiModel.value = cfg.model || provider?.model || ''
    const savedPrompt = cfg.systemPrompt?.trim()
    aiSystemPrompt.value =
      !savedPrompt || savedPrompt === LEGACY_AI_SYSTEM_PROMPT
        ? DEFAULT_AI_SYSTEM_PROMPT
        : cfg.systemPrompt
    aiTemperature.value = cfg.temperature
    aiMaxTokens.value = clampMaxTokens(cfg.maxTokens)
    aiContextChars.value = clampContextChars(cfg.contextChars)
    aiThinking.value = cfg.thinking === 'enabled' ? 'enabled' : 'disabled'
    aiReasoningEffort.value = ['low', 'high', 'max'].includes(cfg.reasoningEffort ?? '')
      ? (cfg.reasoningEffort as AIReasoningEffort)
      : DEFAULT_AI_CONFIG.reasoningEffort
    applyCapabilities(savedProvider, cfg.capabilities)
    customActions.value = Array.isArray(cfg.customActions) ? cfg.customActions : []
  } catch {
    /* AI 配置读取失败 */
  }
}

async function saveAIConfig(): Promise<boolean> {
  aiSaving.value = true
  aiSaveMsg.value = ''
  aiMaxTokens.value = clampMaxTokens(aiMaxTokens.value)
  aiContextChars.value = clampContextChars(aiContextChars.value)
  const contextWindow = Math.trunc(Number(aiContextWindow.value))
  const capabilities: AIModelCapabilities = {
    tools: aiCapTools.value,
    vision: aiCapVision.value,
    embedding: aiCapEmbedding.value
  }
  if (Number.isFinite(contextWindow) && contextWindow > 0) {
    capabilities.contextWindow = contextWindow
  }
  try {
    await window.api.ai.setConfig({
      enabled: aiEnabled.value,
      apiKey: aiApiKey.value,
      provider: aiProvider.value,
      capabilities,
      baseUrl:
        aiBaseUrl.value.trim() ||
        (aiProvider.value === 'custom' ? '' : (currentProvider.value?.baseUrl ?? '')),
      model: aiModel.value.trim() || (currentProvider.value?.model ?? ''),
      systemPrompt: aiSystemPrompt.value,
      temperature: Number(aiTemperature.value),
      maxTokens: aiMaxTokens.value,
      contextChars: aiContextChars.value,
      thinking: isDeepSeek.value ? aiThinking.value : 'disabled',
      reasoningEffort: aiReasoningEffort.value,
      customActions: toPlainCustomActions(customActions.value)
    })
    aiSaveMsg.value = '已保存'
    setTimeout(() => {
      aiSaveMsg.value = ''
    }, 2000)
    return true
  } catch (error) {
    aiSaveMsg.value = `保存失败：${(error as Error).message}`
    return false
  } finally {
    aiSaving.value = false
  }
}

function flashSaved(text: string): void {
  aiSaveMsg.value = text
  setTimeout(() => {
    aiSaveMsg.value = ''
  }, 2000)
}

onMounted(() => {
  void loadAIConfig()
})
</script>

<template>
  <section class="mb-8">
    <div class="overflow-hidden rounded-xl bg-surface-1 ring-1 ring-line-subtle">
      <!-- 启用开关 -->
      <div class="flex items-center gap-3 border-b border-line-subtle px-4 py-3">
        <div
          class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-500/10 text-brand-500"
        >
          <AppIcon icon="sparkling-2-line" :size="16" />
        </div>
        <div class="min-w-0 flex-1">
          <div class="text-[14px] font-medium text-fg-primary">AI 助手</div>
          <div class="mt-0.5 text-[12px] text-fg-tertiary">配置仅存本机</div>
        </div>
        <USwitch v-model="aiEnabled" label="AI 助手" />
      </div>

      <!-- 配置表单 -->
      <div class="space-y-4 px-4 py-4">
        <!-- 服务方：DeepSeek 默认，可切 OpenAI 兼容 / 本地 / 聚合端点（DG-1=A） -->
        <div>
          <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary">服务方</label>
          <UOptionPills
            :model-value="aiProvider"
            :options="AI_PROVIDERS.map((p) => ({ label: p.label, value: p.id }))"
            variant="pill"
            size="sm"
            data-testid="ai-provider"
            @update:model-value="changeProvider"
          />
          <p class="mt-1.5 text-[11px] leading-relaxed text-fg-tertiary">
            {{ currentProvider?.hint }}
          </p>
        </div>
        <div v-if="providerNeedsKey || aiProvider === 'custom'">
          <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary">
            API Key <span v-if="!providerNeedsKey" class="font-normal">（可选）</span>
          </label>
          <UInput
            v-model="aiApiKey"
            type="password"
            :placeholder="aiHasStoredKey ? '已保存（留空保持不变）' : 'sk-...'"
            data-testid="ai-api-key"
          />
          <p
            v-if="aiProvider === 'custom'"
            class="mt-1.5 text-[11px] leading-relaxed text-fg-tertiary"
          >
            远程端点必须填 Key；本机 / 局域网地址可以留空。
          </p>
        </div>
        <div
          v-else
          class="rounded-lg bg-surface-2 px-3 py-2.5 text-[12px] text-fg-tertiary ring-1 ring-line-subtle"
        >
          本地端点无需 API Key，直接连接模型服务。
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary">Base URL</label>
            <UInput
              v-model="aiBaseUrl"
              :placeholder="currentProvider?.baseUrl || 'https://your-endpoint/v1'"
              data-testid="ai-base-url"
            />
          </div>
          <div>
            <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary">模型</label>
            <UInput
              v-model="aiModel"
              :placeholder="currentProvider?.model || '模型名'"
              data-testid="ai-model"
            />
            <p class="mt-1.5 text-[11px] leading-relaxed text-fg-tertiary">
              {{ modelHelp }}<span v-if="isDeepSeek">。旧的 deepseek-chat 已于 2026-07-24 停用。</span>
            </p>
          </div>
        </div>
        <div v-if="isDeepSeek" class="grid grid-cols-2 gap-3">
          <div>
            <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary">思考模式</label>
            <UOptionPills
              v-model="aiThinking"
              :options="AI_THINKING_OPTIONS"
              size="sm"
              data-testid="ai-thinking"
            />
            <p class="mt-1.5 text-[11px] leading-relaxed text-fg-tertiary">
              关闭更快、更省；开启后模型会先推理再回答。
            </p>
          </div>
          <div>
            <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary">推理强度</label>
            <UOptionPills
              v-model="aiReasoningEffort"
              :options="AI_REASONING_EFFORT_OPTIONS"
              :disabled="aiThinking === 'disabled'"
              size="sm"
              data-testid="ai-reasoning-effort"
            />
            <p class="mt-1.5 text-[11px] leading-relaxed text-fg-tertiary">
              {{ aiThinking === 'enabled' ? '强度越高越慢、消耗越多。' : '先开启思考模式。' }}
            </p>
          </div>
        </div>
        <p v-else class="text-[11px] leading-relaxed text-fg-tertiary">
          思考参数是 DeepSeek 专属；当前服务方按标准 OpenAI 兼容请求发送，不携带 thinking 字段。
        </p>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary">
              最大输出（tokens）
            </label>
            <UInput
              v-model.number="aiMaxTokens"
              type="number"
              :min="1"
              :max="DEEPSEEK_MAX_OUTPUT_TOKENS"
              placeholder="8192"
              data-testid="ai-max-tokens"
            />
            <p class="mt-1.5 text-[11px] leading-relaxed text-fg-tertiary">
              <span v-if="isDeepSeek">
                范围 1–{{ DEEPSEEK_MAX_OUTPUT_TOKENS.toLocaleString() }}；思考模式下包含推理长度。
              </span>
              <span v-else>按模型上限填写，默认 8192；超出上限由服务方返回错误。</span>
            </p>
          </div>
          <div>
            <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary">
              上下文预算（字符）
            </label>
            <UInput
              v-model.number="aiContextChars"
              type="number"
              :min="0"
              :max="AI_MAX_CONTEXT_CHARS"
              placeholder="0（不限制）"
              data-testid="ai-context-chars"
            />
            <p class="mt-1.5 text-[11px] leading-relaxed text-fg-tertiary">
              0 = 不裁剪；只影响历史消息发送量，模型上下文窗口见下方能力标记。
            </p>
          </div>
        </div>
        <!-- 能力标记：只用于路由，不自动探测（WP1-02） -->
        <div>
          <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary">
            模型能力（只用于路由，不自动探测）
          </label>
          <div class="flex flex-wrap items-center gap-x-6 gap-y-2">
            <div class="flex items-center gap-2 text-[12px] text-fg-secondary">
              <USwitch
                v-model="aiCapTools"
                size="sm"
                label="工具调用"
                data-testid="ai-cap-tools"
              />
              工具调用
            </div>
            <div class="flex items-center gap-2 text-[12px] text-fg-secondary">
              <USwitch
                v-model="aiCapVision"
                size="sm"
                label="视觉输入"
                data-testid="ai-cap-vision"
              />
              视觉输入
            </div>
            <div class="flex items-center gap-2 text-[12px] text-fg-secondary">
              <USwitch
                v-model="aiCapEmbedding"
                size="sm"
                label="向量嵌入"
                data-testid="ai-cap-embedding"
              />
              向量嵌入
            </div>
          </div>
          <div class="mt-2 max-w-[220px]">
            <label class="mb-1 block text-[11px] text-fg-tertiary">上下文窗口（tokens）</label>
            <UInput
              v-model.number="aiContextWindow"
              type="number"
              :min="1"
              placeholder="未知则不填"
              data-testid="ai-context-window"
            />
          </div>
          <p class="mt-1.5 text-[11px] leading-relaxed text-fg-tertiary">
            模型不支持工具时，Agent 会降级为普通问答；视觉关闭时图片只走 OCR；嵌入关闭时不做本地向量召回。
          </p>
        </div>
        <div>
          <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary">系统提示词</label>
          <UTextarea v-model="aiSystemPrompt" :rows="6" />
        </div>
        <div class="flex items-center gap-3">
          <label class="shrink-0 text-[12px] font-medium text-fg-tertiary">
            温度 {{ aiTemperature }}
            <span v-if="isDeepSeek && aiThinking === 'enabled'" class="text-fg-muted">
              （思考模式下不生效）
            </span>
          </label>
          <USlider
            v-model="aiTemperature"
            :min="0"
            :max="2"
            :step="0.1"
            :disabled="isDeepSeek && aiThinking === 'enabled'"
            label="AI 温度"
            class="flex-1"
          />
        </div>
        <div v-if="aiModels.length > 0" class="space-y-1.5">
          <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary">
            探测到的模型（{{ aiModels.length }}）
          </label>
          <UOptionPills
            v-model="aiModel"
            variant="pill"
            size="sm"
            class="max-h-28 overflow-y-auto"
            :options="aiModels.map((m) => ({ label: m, value: m }))"
          />
        </div>
        <div class="flex items-center gap-3">
          <UButton size="sm" variant="primary" :loading="aiSaving" @click="saveAIConfig"
            >保存配置</UButton
          >
          <UButton size="sm" variant="ghost" :loading="aiProbing" @click="probeModels">
            探测端点
          </UButton>
          <span v-if="aiSaveMsg" class="text-[12px] text-fg-tertiary">{{ aiSaveMsg }}</span>
        </div>
        <p v-if="aiProbeMsg" class="text-[12px] text-fg-tertiary" data-testid="ai-probe-msg">
          {{ aiProbeMsg }}
        </p>
      </div>
    </div>
    <AIActionsSection v-model="customActions" @saved="flashSaved('自定义动作已保存')" />
  </section>
</template>
