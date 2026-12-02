<template>
  <div v-if="visible" class="selection-overlay" @mousedown.prevent="$emit('close')">
    <div class="selection-panel" @mousedown.stop>
      <div class="selection-head">
        <span class="selection-title">Quick AI</span>
        <span v-if="preview" class="selection-preview" :title="text">{{ preview }}</span>
      </div>
      <div class="selection-actions">
        <button
          v-for="(action, i) in actions"
          :key="action.id"
          type="button"
          class="selection-action"
          :class="{ active: i === activeIndex }"
          @mouseenter="activeIndex = i"
          @mousedown.prevent="choose(action.id)"
        >
          <span class="selection-label">{{ action.label }}</span>
          <span class="selection-hint">{{ action.hint }}</span>
          <kbd>{{ i + 1 }}</kbd>
        </button>
      </div>
      <div class="selection-foot">↑↓ 选择 · ↵ 执行 · esc 关闭</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { SELECTION_AI_ACTIONS, type SelectionAiActionId } from '@shared/aiAsk'

/**
 * 划词动作选择（B1 第二刀）。
 * 捕获到的选中文本先停在这里，用户选动作后才发给模型——不在热键一按下就
 * 默认「解释」，避免误发、也避免用户为一次选中付两次调用。
 */
const props = defineProps<{ visible: boolean; text: string }>()
const emit = defineEmits<{
  (e: 'select', action: SelectionAiActionId): void
  (e: 'close'): void
}>()

const actions = SELECTION_AI_ACTIONS
const activeIndex = ref(0)

const preview = computed(() => {
  const t = props.text.replace(/\s+/g, ' ').trim()
  return t.length > 80 ? `${t.slice(0, 80)}…` : t
})

function choose(id: SelectionAiActionId): void {
  emit('select', id)
}

function onKeydown(e: KeyboardEvent): void {
  if (!props.visible) return
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    emit('close')
    return
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    e.stopPropagation()
    const dir = e.key === 'ArrowDown' ? 1 : -1
    activeIndex.value = (activeIndex.value + dir + actions.length) % actions.length
    return
  }
  if (e.key === 'Enter') {
    e.preventDefault()
    e.stopPropagation()
    const action = actions[activeIndex.value]
    if (action) choose(action.id)
    return
  }
  const n = Number.parseInt(e.key, 10)
  if (n >= 1 && n <= actions.length) {
    e.preventDefault()
    e.stopPropagation()
    const action = actions[n - 1]
    if (action) choose(action.id)
  }
}

watch(
  () => props.visible,
  (on) => {
    if (on) {
      activeIndex.value = 0
      window.addEventListener('keydown', onKeydown, { capture: true })
    } else {
      window.removeEventListener('keydown', onKeydown, { capture: true })
    }
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown, { capture: true })
})
</script>

<style scoped>
.selection-overlay {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.28);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 40;
}

.selection-panel {
  width: min(440px, calc(100% - 48px));
  background: var(--frond-capsule-bg-elevated, var(--launcher-bg-elevated));
  border: 1px solid var(--launcher-border);
  border-radius: 12px;
  padding: 14px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.24);
}

.selection-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 0 2px 10px;
}

.selection-title {
  flex-shrink: 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--launcher-text);
}

.selection-preview {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  color: var(--launcher-text-muted);
}

.selection-actions {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.selection-action {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 8px 10px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--launcher-text-dim);
  text-align: left;
  cursor: pointer;
}

.selection-action.active {
  border-color: var(--launcher-border);
  background: var(--launcher-selected-bg);
  color: var(--launcher-text);
}

.selection-label {
  flex-shrink: 0;
  font-size: 12px;
  font-weight: 600;
}

.selection-hint {
  min-width: 0;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  color: var(--launcher-text-muted);
}

.selection-action kbd {
  flex-shrink: 0;
  font-family: inherit;
  font-size: 10px;
  color: var(--launcher-text-muted);
  border: 1px solid var(--launcher-border);
  border-radius: 4px;
  padding: 1px 5px;
}

.selection-foot {
  margin-top: 10px;
  font-size: 10px;
  color: var(--launcher-text-faint);
  text-align: center;
}
</style>
