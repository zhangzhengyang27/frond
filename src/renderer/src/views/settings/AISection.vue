<script setup lang="ts">
/**
 * 设置 · AI 配置分区（C3 后续，2026-12-02 自 SettingsView.vue 抽出）
 *
 * 自管读取/保存：设置页只负责渲染这一节，不再替它背状态。
 */
import { onMounted, ref } from 'vue'
import AppIcon from '@components/AppIcon.vue'
import {
  AI_MAX_CONTEXT_CHARS,
  AI_REASONING_EFFORT_OPTIONS,
  AI_THINKING_OPTIONS,
  DEEPSEEK_BASE_URL,
  DEEPSEEK_DEFAULT_MODEL,
  DEEPSEEK_MAX_OUTPUT_TOKENS,
  DEEPSEEK_MODEL_OPTIONS,
  DEFAULT_AI_CONFIG,
  DEFAULT_AI_SYSTEM_PROMPT,
  LEGACY_AI_SYSTEM_PROMPT,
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
const aiApiKey = ref('')
// 脱敏回传（B40）：本机是否已存 Key（口令框占位提示用；留空保存 = 保持原值）
const aiHasStoredKey = ref(false)
const aiBaseUrl = ref(DEEPSEEK_BASE_URL)
const aiModel = ref(DEEPSEEK_DEFAULT_MODEL)
const modelHelp = DEEPSEEK_MODEL_OPTIONS.map((item) => `${item.value}（${item.label}）`).join('；')
const aiSystemPrompt = ref(DEFAULT_AI_SYSTEM_PROMPT)
const aiTemperature = ref(0.7)
const aiMaxTokens = ref(8192)
const aiContextChars = ref(0)
const aiThinking = ref<AIThinkingMode>('disabled')
const aiReasoningEffort = ref<AIReasoningEffort>('high')
const aiSaving = ref(false)
const aiSaveMsg = ref('')
/** DeepSeek 端点探测到的模型清单 */
const aiModels = ref<string[]>([])
const aiProbing = ref(false)
const aiProbeMsg = ref('')
const customActions = ref<AICustomAction[]>([])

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

async function probeModels(): Promise<void> {
  aiProbing.value = true
  aiProbeMsg.value = ''
  aiModels.value = []
  try {
    // 探测的是**已保存**的配置，所以未保存的改动要先落盘
    await saveAIConfig()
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
      customActions?: AICustomAction[]
    }
    // 只保留 DeepSeek：旧版本存过 OpenAI/Ollama 等 provider 时，界面回到
    // DeepSeek 默认端点；旧的 deepseek-chat 模型名也这里一起迁移。
    const legacyProvider = !!cfg.provider && cfg.provider !== 'deepseek'
    const retiredModel = !(cfg.model ?? '').trim() || (cfg.model ?? '').trim() === 'deepseek-chat'
    aiEnabled.value = cfg.enabled
    aiApiKey.value = cfg.apiKey
    aiHasStoredKey.value = !!cfg.hasApiKey
    aiBaseUrl.value = legacyProvider ? DEEPSEEK_BASE_URL : cfg.baseUrl || DEEPSEEK_BASE_URL
    aiModel.value = legacyProvider || retiredModel ? DEEPSEEK_DEFAULT_MODEL : cfg.model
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
    customActions.value = Array.isArray(cfg.customActions) ? cfg.customActions : []
  } catch {
    /* AI 配置读取失败 */
  }
}

async function saveAIConfig(): Promise<void> {
  aiSaving.value = true
  aiSaveMsg.value = ''
  aiMaxTokens.value = clampMaxTokens(aiMaxTokens.value)
  aiContextChars.value = clampContextChars(aiContextChars.value)
  try {
    await window.api.ai.setConfig({
      enabled: aiEnabled.value,
      apiKey: aiApiKey.value,
      baseUrl: aiBaseUrl.value.trim() || DEEPSEEK_BASE_URL,
      model: aiModel.value.trim() || DEEPSEEK_DEFAULT_MODEL,
      systemPrompt: aiSystemPrompt.value,
      temperature: Number(aiTemperature.value),
      maxTokens: aiMaxTokens.value,
      contextChars: aiContextChars.value,
      thinking: aiThinking.value,
      reasoningEffort: aiReasoningEffort.value,
      provider: 'deepseek',
      customActions: toPlainCustomActions(customActions.value)
    } as unknown as Parameters<NonNullable<(typeof window.api)['ai']>['setConfig']>[0])
    aiSaveMsg.value = '已保存'
    setTimeout(() => {
      aiSaveMsg.value = ''
    }, 2000)
  } catch (error) {
    aiSaveMsg.value = `保存失败：${(error as Error).message}`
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
        <!-- 只保留一套大模型配置：DeepSeek -->
        <div>
          <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary">服务方</label>
          <div
            class="flex items-center gap-3 rounded-lg bg-surface-2 px-3 py-2.5 ring-1 ring-line-subtle"
          >
            <div
              class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-500/10 text-brand-500"
            >
              <AppIcon icon="sparkling-2-line" :size="16" />
            </div>
            <div class="min-w-0 flex-1">
              <div class="text-[13px] font-medium text-fg-primary">DeepSeek</div>
              <div class="mt-0.5 text-[12px] text-fg-tertiary">
                api.deepseek.com · 仅保留这一套模型配置
              </div>
            </div>
            <span class="shrink-0 text-[12px] text-fg-tertiary">固定</span>
          </div>
        </div>
        <div>
          <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary">API Key</label>
          <UInput
            v-model="aiApiKey"
            type="password"
            :placeholder="aiHasStoredKey ? '已保存（留空保持不变）' : 'sk-...'"
          />
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary">Base URL</label>
            <UInput v-model="aiBaseUrl" placeholder="https://api.deepseek.com/v1" />
          </div>
          <div>
            <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary">模型</label>
            <UInput v-model="aiModel" placeholder="deepseek-flash" />
            <p class="mt-1.5 text-[11px] leading-relaxed text-fg-tertiary">
              {{ modelHelp }}。旧的 deepseek-chat 已于 2026-07-24 停用。
            </p>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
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
              范围 1–{{ DEEPSEEK_MAX_OUTPUT_TOKENS.toLocaleString() }}；思考模式下包含推理长度。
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
              0 = 不裁剪；只影响历史消息发送量，模型窗口固定 1M tokens。
            </p>
          </div>
        </div>
        <div>
          <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary">系统提示词</label>
          <UTextarea v-model="aiSystemPrompt" :rows="6" />
        </div>
        <div class="flex items-center gap-3">
          <label class="shrink-0 text-[12px] font-medium text-fg-tertiary">
            温度 {{ aiTemperature }}
            <span v-if="aiThinking === 'enabled'" class="text-fg-muted">（思考模式下不生效）</span>
          </label>
          <USlider
            v-model="aiTemperature"
            :min="0"
            :max="2"
            :step="0.1"
            :disabled="aiThinking === 'enabled'"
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
