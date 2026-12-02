<script setup lang="ts">
/**
 * 设置 · AI 配置分区（C3 后续，2026-12-02 自 SettingsView.vue 抽出）
 *
 * 自管读取/保存：设置页只负责渲染这一节，不再替它背状态。
 */
import { computed, onMounted, ref } from 'vue'
import AppIcon from '@components/AppIcon.vue'
import { AI_PROVIDERS, findProvider, type AIProviderPreset } from '@shared/ai'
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
const aiBaseUrl = ref('https://api.openai.com/v1')
const aiModel = ref('gpt-4o-mini')
const aiSystemPrompt = ref('你是一个简洁高效的助手，回答尽量简短直接。')
const aiTemperature = ref(0.7)
const aiSaving = ref(false)
const aiSaveMsg = ref('')
/** BYOM（P-4①）：内置 provider 选择 + 端点探测到的模型清单 */
const aiProvider = ref<AIProviderPreset['id'] | ''>('')
const aiModels = ref<string[]>([])
const aiProbing = ref(false)
const aiProbeMsg = ref('')

const pickedProvider = computed(() => findProvider(aiProvider.value || undefined))

/** 选 provider = 把这张表填好，不自动保存：改哪个字段都还得用户自己确认 */
function pickProvider(p: AIProviderPreset): void {
  aiProvider.value = p.id
  if (p.baseUrl) aiBaseUrl.value = p.baseUrl
  if (p.model) aiModel.value = p.model
  aiProbeMsg.value = p.keyRequired ? '' : '本地端点不需要 API Key，直接保存后点「探测」'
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
      provider?: AIProviderPreset['id']
    }
    aiProvider.value = cfg.provider ?? ''
    aiEnabled.value = cfg.enabled
    aiApiKey.value = cfg.apiKey
    aiHasStoredKey.value = !!cfg.hasApiKey
    aiBaseUrl.value = cfg.baseUrl
    aiModel.value = cfg.model
    aiSystemPrompt.value = cfg.systemPrompt
    aiTemperature.value = cfg.temperature
  } catch {
    /* AI 配置读取失败 */
  }
}

async function saveAIConfig(): Promise<void> {
  aiSaving.value = true
  aiSaveMsg.value = ''
  try {
    await window.api.ai.setConfig({
      enabled: aiEnabled.value,
      apiKey: aiApiKey.value,
      baseUrl: aiBaseUrl.value,
      model: aiModel.value,
      systemPrompt: aiSystemPrompt.value,
      temperature: Number(aiTemperature.value),
      provider: aiProvider.value || undefined
    } as unknown as Parameters<NonNullable<(typeof window.api)['ai']>['setConfig']>[0])
    aiSaveMsg.value = '已保存'
    setTimeout(() => {
      aiSaveMsg.value = ''
    }, 2000)
  } catch {
    aiSaveMsg.value = '保存失败'
  } finally {
    aiSaving.value = false
  }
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
                <!-- provider 目录（P-4① BYOM）：点一下只是把表填好，不自动保存 -->
                <div>
                  <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary"
                    >服务方</label
                  >
                  <UOptionPills
                    :model-value="aiProvider"
                    variant="pill"
                    size="sm"
                    :options="
                      AI_PROVIDERS.map((p) => ({
                        label: p.label,
                        value: p.id,
                        attrs: { title: p.hint || p.baseUrl }
                      }))
                    "
                    @update:model-value="
                      (id: string) => pickProvider(AI_PROVIDERS.find((p) => p.id === id)!)
                    "
                  />
                  <p v-if="pickedProvider?.hint" class="mt-1.5 text-[12px] text-fg-tertiary">
                    {{ pickedProvider.hint }}
                  </p>
                </div>
                <div>
                  <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary">
                    API Key
                    <span
                      v-if="pickedProvider && !pickedProvider.keyRequired"
                      class="text-fg-tertiary/70"
                    >
                      （本地端点可留空）
                    </span>
                  </label>
                  <UInput
                    v-model="aiApiKey"
                    type="password"
                    :placeholder="aiHasStoredKey ? '已保存（留空保持不变）' : 'sk-...'"
                  />
                </div>
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary"
                      >Base URL</label
                    >
                    <UInput v-model="aiBaseUrl" placeholder="https://api.openai.com/v1" />
                  </div>
                  <div>
                    <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary"
                      >模型</label
                    >
                    <UInput v-model="aiModel" placeholder="gpt-4o-mini" />
                  </div>
                </div>
                <div>
                  <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary"
                    >系统提示词</label
                  >
                  <UTextarea v-model="aiSystemPrompt" :rows="2" />
                </div>
                <div class="flex items-center gap-3">
                  <label class="shrink-0 text-[12px] font-medium text-fg-tertiary"
                    >温度 {{ aiTemperature }}</label
                  >
                  <USlider
                    v-model="aiTemperature"
                    :min="0"
                    :max="2"
                    :step="0.1"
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
                <p
                  v-if="aiProbeMsg"
                  class="text-[12px] text-fg-tertiary"
                  data-testid="ai-probe-msg"
                >
                  {{ aiProbeMsg }}
                </p>
              </div>
            </div>
          </section>
</template>
