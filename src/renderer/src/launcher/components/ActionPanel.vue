<template>
  <div class="launcher-actions" data-testid="action-panel">
    <div class="launcher-actions-title">{{ title }}</div>
    <div
      id="launcher-action-list"
      class="launcher-actions-list"
      role="listbox"
      aria-label="可用动作"
    >
      <div
        v-for="(act, i) in actions"
        :id="`launcher-action-opt-${i}`"
        :key="act.id"
        class="launcher-action"
        role="option"
        :aria-selected="i === actionIndex"
        :class="{ selected: i === actionIndex }"
        @mouseenter="$emit('update:actionIndex', i)"
        @mousedown.prevent="act.run()"
      >
        <AppIcon :icon="act.icon" :size="14" class="launcher-action-icon" />
        <span class="launcher-action-label">{{ act.label }}</span>
        <!-- 键帽只由真实绑定生成：声明了 key 用 prettyKey，否则仅主动作的 ↵ -->
        <kbd v-if="act.key || act.hint" class="launcher-action-keys">{{
          act.key ? prettyKey(act.key) : act.hint
        }}</kbd>
      </div>
    </div>
    <!-- 空态在 listbox 外面：listbox 的直接子节点只该是 option -->
    <div v-if="actions.length === 0" class="launcher-actions-empty">没有匹配的动作</div>
    <input
      ref="inputRef"
      class="launcher-actions-filter"
      type="text"
      role="combobox"
      aria-label="搜索动作"
      aria-autocomplete="list"
      aria-expanded="true"
      aria-controls="launcher-action-list"
      :aria-activedescendant="actions.length > 0 ? `launcher-action-opt-${actionIndex}` : undefined"
      placeholder="搜索动作…"
      spellcheck="false"
      :value="filter"
      @input="onInput"
      @keydown="onFilterKeydown"
    />
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import AppIcon from '@components/AppIcon.vue'
import type { PanelAction } from '../composables/useActionPanel'
import { prettyKey } from '../composables/modifierKeys'

/** 结果级动作面板（M1.2 → I4 Raycast 化）；C3 第三刀自 LauncherApp 抽出 */
const props = defineProps<{
  title: string
  actions: PanelAction[]
  actionIndex: number
  filter: string
}>()
const emit = defineEmits<{
  (e: 'update:actionIndex', index: number): void
  (e: 'update:filter', value: string): void
  (e: 'close'): void
}>()

const inputRef = ref<HTMLInputElement | null>(null)

function onInput(event: Event): void {
  emit('update:filter', (event.target as HTMLInputElement).value)
}

/** 过滤框键盘：↑↓ 选择 / ↵ 执行 / Esc 关面板（C3 第三刀从父级移入） */
function onFilterKeydown(e: KeyboardEvent): void {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    const count = props.actions.length
    if (count === 0) return
    emit(
      'update:actionIndex',
      e.key === 'ArrowDown'
        ? Math.min(props.actionIndex + 1, count - 1)
        : Math.max(props.actionIndex - 1, 0)
    )
    return
  }
  if (e.key === 'Enter') {
    e.preventDefault()
    props.actions[props.actionIndex]?.run()
    return
  }
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    emit('close')
  }
}

// 面板每次打开都重建（父级 v-if）：挂载即聚焦过滤框（Raycast 行为）
onMounted(() => {
  inputRef.value?.focus()
})
</script>

<style scoped>
.launcher-actions {
  position: absolute;
  top: calc(var(--launcher-search-height) + 4px);
  right: 12px;
  z-index: 20;
  width: 460px;
  max-height: 380px;
  display: flex;
  flex-direction: column;
  border-radius: 10px;
  border: 1px solid var(--launcher-border);
  background: var(--launcher-popover-bg);
  backdrop-filter: var(--launcher-blur);
  -webkit-backdrop-filter: var(--launcher-blur);
  box-shadow: 0 10px 40px rgba(0, 0, 0, 0.15);
  padding: 6px;
  box-sizing: border-box;
}

.launcher-actions-title {
  padding: 4px 10px 8px;
  font-size: 11px;
  font-weight: 500;
  color: var(--launcher-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex-shrink: 0;
}

.launcher-actions-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.launcher-action {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 7px;
  font-size: 13px;
  color: var(--launcher-text-dim);
  cursor: pointer;
}

.launcher-action.selected {
  background: var(--launcher-selected-bg);
  color: var(--launcher-text);
}

.launcher-action-icon {
  color: var(--launcher-text-muted);
  flex-shrink: 0;
}

.launcher-action.selected .launcher-action-icon {
  color: var(--launcher-accent);
}

.launcher-action-label {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.launcher-action-keys {
  font-family: inherit;
  font-size: 11px;
  color: var(--launcher-text-dim);
  border: 1px solid var(--launcher-border);
  border-radius: 4px;
  padding: 2px 6px;
  background: var(--frond-capsule-bg-elevated, var(--launcher-bg-elevated));
  flex-shrink: 0;
}

.launcher-actions-empty {
  padding: 14px 10px;
  font-size: 12px;
  color: var(--launcher-text-faint);
  text-align: center;
}

.launcher-actions-filter {
  flex-shrink: 0;
  margin-top: 6px;
  height: 32px;
  border: 1px solid var(--launcher-hairline);
  outline: none;
  background: var(--launcher-input-bg);
  color: var(--launcher-text);
  font-size: 13px;
  border-radius: 7px;
  padding: 0 10px;
  box-sizing: border-box;
}

.launcher-actions-filter::placeholder {
  color: var(--launcher-text-faint);
}
</style>
