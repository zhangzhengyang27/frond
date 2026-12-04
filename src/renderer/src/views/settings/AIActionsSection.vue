<script setup lang="ts">
/**
 * 设置 · 自定义 AI 动作
 *
 * 与内置动作共用 @shared/aiActions 的执行器和变量规则；这里只负责编辑与持久化。
 * 每个动作保存后立即写 AIConfig，避免用户以为“改完自动生效”却忘了点底部保存。
 */
import { ref } from 'vue'
import AppIcon from '@components/AppIcon.vue'
import UButton from '@components/ui/UButton.vue'
import UInput from '@components/ui/UInput.vue'
import UOptionPills from '@components/ui/UOptionPills.vue'
import USwitch from '@components/ui/USwitch.vue'
import UTextarea from '@components/ui/UTextarea.vue'
import {
  AI_ACTION_CONTEXT_OPTIONS,
  AI_ACTION_OUTPUT_OPTIONS,
  toPlainCustomActions,
  type AIActionOutput,
  type AIContextKind,
  type AICustomAction
} from '@shared/aiActions'

const props = defineProps<{ modelValue: AICustomAction[] }>()
const emit = defineEmits<{ 'update:modelValue': [value: AICustomAction[]]; saved: [] }>()

const draft = ref<AICustomAction | null>(null)
const editingId = ref<string | null>(null)
const saving = ref(false)
const message = ref('')
const variableHint = '{{selection}}、{{text}}、{{date}}'

function contextLabel(value: AIContextKind): string {
  return AI_ACTION_CONTEXT_OPTIONS.find((item) => item.value === value)?.label ?? value
}

function blankAction(): AICustomAction {
  return {
    id: '',
    label: '',
    hint: '自定义动作',
    icon: 'sparkling-2-line',
    contexts: ['text'],
    prompt: '',
    output: 'preview',
    enabled: true
  }
}

function startNew(): void {
  draft.value = blankAction()
  editingId.value = null
  message.value = ''
}

function startEdit(action: AICustomAction): void {
  draft.value = { ...action, contexts: [...action.contexts] }
  editingId.value = action.id
  message.value = ''
}

function cancelEdit(): void {
  draft.value = null
  editingId.value = null
}

function toggleContext(kind: AIContextKind): void {
  const action = draft.value
  if (!action) return
  action.contexts = action.contexts.includes(kind)
    ? action.contexts.filter((item) => item !== kind)
    : [...action.contexts, kind]
}

async function persist(next: AICustomAction[]): Promise<boolean> {
  saving.value = true
  try {
    const plain = toPlainCustomActions(next)
    await window.api.ai.setConfig({ customActions: plain })
    emit('update:modelValue', plain)
    emit('saved')
    return true
  } catch (error) {
    message.value = `保存失败：${error instanceof Error ? error.message : String(error)}`
    return false
  } finally {
    saving.value = false
  }
}

async function saveDraft(): Promise<void> {
  const action = draft.value
  if (!action) return
  const label = action.label.trim()
  const prompt = action.prompt.trim()
  if (!label || !prompt || action.contexts.length === 0) {
    message.value = '标题、提示词和至少一个适用场景不能为空'
    return
  }
  const id = editingId.value ?? `custom-${Date.now().toString(36)}`
  if (!editingId.value && props.modelValue.some((item) => item.id === id)) {
    message.value = '动作 ID 冲突，请重试'
    return
  }
  const nextAction: AICustomAction = {
    ...action,
    id,
    label,
    prompt,
    hint: action.hint.trim() || '自定义动作',
    icon: action.icon.trim() || 'sparkling-2-line',
    enabled: true
  }
  const next = editingId.value
    ? props.modelValue.map((item) => (item.id === editingId.value ? nextAction : item))
    : [...props.modelValue, nextAction]
  if (await persist(next)) {
    message.value = '已保存，下次打开动作面板即可使用'
    draft.value = null
    editingId.value = null
  }
}

async function toggleEnabled(action: AICustomAction): Promise<void> {
  const next = props.modelValue.map((item) =>
    item.id === action.id ? { ...item, enabled: item.enabled === false } : item
  )
  await persist(next)
}

async function removeAction(action: AICustomAction): Promise<void> {
  const next = props.modelValue.filter((item) => item.id !== action.id)
  if (await persist(next)) {
    if (editingId.value === action.id) cancelEdit()
    message.value = '已删除'
  }
}

function outputLabel(value: AIActionOutput): string {
  return AI_ACTION_OUTPUT_OPTIONS.find((item) => item.value === value)?.label ?? value
}
</script>

<template>
  <section class="mt-4 overflow-hidden rounded-xl bg-surface-1 ring-1 ring-line-subtle">
    <div class="flex items-center gap-3 border-b border-line-subtle px-4 py-3">
      <div
        class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-500/10 text-brand-500"
      >
        <AppIcon icon="sparkling-2-line" :size="16" />
      </div>
      <div class="min-w-0 flex-1">
        <div class="text-[14px] font-medium text-fg-primary">自定义 AI 动作</div>
        <div class="mt-0.5 text-[12px] text-fg-tertiary">
          选中内容后出现在动作面板；支持 {{ variableHint }} 等变量
        </div>
      </div>
      <UButton size="sm" variant="ghost" @click="startNew">新建动作</UButton>
    </div>

    <div v-if="draft" class="space-y-3 border-b border-line-subtle bg-surface-2/60 px-4 py-4">
      <div class="grid gap-3 sm:grid-cols-2">
        <div>
          <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary">标题</label>
          <UInput v-model="draft.label" placeholder="例如：写成客户邮件" />
        </div>
        <div>
          <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary">副标题</label>
          <UInput v-model="draft.hint" placeholder="一句话说明这个动作做什么" />
        </div>
      </div>

      <div>
        <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary">适用场景</label>
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="item in AI_ACTION_CONTEXT_OPTIONS"
            :key="item.value"
            type="button"
            class="rounded-full px-2.5 py-1 text-[12px] transition-colors"
            :class="
              draft.contexts.includes(item.value)
                ? 'bg-brand-500 font-medium text-white'
                : 'bg-surface-2 text-fg-primary hover:bg-surface-hover'
            "
            @click="toggleContext(item.value)"
          >
            {{ item.label }}
          </button>
        </div>
      </div>

      <div>
        <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary">
          提示词
          <span class="font-normal text-fg-tertiary/70">
            · 双击变量可复制，变量为空时自动去掉
          </span>
        </label>
        <UTextarea
          v-model="draft.prompt"
          :rows="4"
          placeholder="把这段内容变成给客户的邮件，语气正式：\n\n{{selection}}"
        />
      </div>

      <div class="grid gap-3 sm:grid-cols-2">
        <div>
          <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary">完成后</label>
          <UOptionPills
            v-model="draft.output"
            variant="pill"
            size="sm"
            :options="
              AI_ACTION_OUTPUT_OPTIONS.map((item) => ({ label: item.label, value: item.value }))
            "
          />
        </div>
        <div>
          <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary">图标</label>
          <UInput v-model="draft.icon" placeholder="sparkling-2-line" />
        </div>
      </div>

      <div class="flex items-center gap-2">
        <UButton size="sm" variant="primary" :loading="saving" @click="saveDraft">保存动作</UButton>
        <UButton size="sm" variant="ghost" @click="cancelEdit">取消</UButton>
        <span v-if="message" class="text-[12px] text-fg-tertiary">{{ message }}</span>
      </div>
    </div>

    <div v-if="modelValue.length > 0" class="divide-y divide-line-subtle">
      <div v-for="action in modelValue" :key="action.id" class="flex items-center gap-3 px-4 py-3">
        <div
          class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-fg-secondary"
        >
          <AppIcon :icon="action.icon || 'sparkling-2-line'" :size="15" />
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2">
            <span class="truncate text-[13px] font-medium text-fg-primary">{{ action.label }}</span>
            <span
              v-if="action.enabled === false"
              class="rounded bg-surface-2 px-1.5 py-0.5 text-[10px] text-fg-tertiary"
            >
              已停用
            </span>
          </div>
          <div class="mt-0.5 truncate text-[12px] text-fg-tertiary">
            {{ action.hint }} · {{ outputLabel(action.output) }} ·
            {{ action.contexts.map(contextLabel).join(' / ') }}
          </div>
        </div>
        <USwitch
          :model-value="action.enabled !== false"
          :label="`启用 ${action.label}`"
          @update:model-value="toggleEnabled(action)"
        />
        <button
          type="button"
          class="rounded-md px-2 py-1 text-[12px] text-fg-secondary hover:bg-surface-hover"
          @click="startEdit(action)"
        >
          编辑
        </button>
        <button
          type="button"
          class="rounded-md px-2 py-1 text-[12px] text-fg-tertiary hover:bg-surface-hover"
          @click="removeAction(action)"
        >
          删除
        </button>
      </div>
    </div>
    <div v-else class="px-4 py-5 text-[12px] text-fg-tertiary">
      还没有自定义动作。新建一个，例如「把选中文本写成客户邮件」。
    </div>

    <div
      v-if="message && !draft"
      class="border-t border-line-subtle px-4 py-2 text-[12px] text-fg-tertiary"
    >
      {{ message }}
    </div>
  </section>
</template>
