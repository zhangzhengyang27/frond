<template>
  <div class="launcher-footer">
    <button
      class="launcher-footer-menu"
      title="快捷键（?）"
      @mousedown.prevent="$emit('shortcuts')"
    >
      <AppIcon icon="menu-line" :size="16" />
    </button>
    <div class="launcher-footer-actions">
      <button class="launcher-footer-btn" @mousedown.prevent="$emit('run')">
        <kbd>↵</kbd> {{ primaryLabel }}
      </button>
      <button class="launcher-footer-btn" @mousedown.prevent="$emit('actions')">
        <kbd>⌘K</kbd> 动作
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import AppIcon from '@components/AppIcon.vue'

/** 底部动作栏（B1 → V4 Raycast 化）；C3 第三刀从 LauncherApp 抽出 */
defineProps<{ primaryLabel: string }>()
defineEmits<{
  (e: 'shortcuts'): void
  (e: 'run'): void
  (e: 'actions'): void
}>()
</script>

<style scoped>
.launcher-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  border-top: 1px solid var(--launcher-hairline);
  flex-shrink: 0;
  min-height: var(--launcher-footer-height);
  box-sizing: border-box;
}

.launcher-footer-menu {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  background: transparent;
  color: var(--launcher-text-muted);
  border-radius: 6px;
  cursor: pointer;
  transition: background 0.1s ease;
}

.launcher-footer-menu:hover {
  background: var(--launcher-selected-bg);
  color: var(--launcher-text);
}

.launcher-footer-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.launcher-footer-btn {
  display: flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  border: 1px solid var(--launcher-border);
  background: var(--frond-capsule-bg-elevated, var(--launcher-bg-elevated));
  color: var(--launcher-text-dim);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  padding: 0 10px;
  border-radius: 8px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
  transition: all 0.1s ease;
  box-sizing: border-box;
}

.launcher-footer-btn:hover {
  background: var(--launcher-result-hover);
  color: var(--launcher-text);
}

.launcher-footer-btn kbd {
  font-family: inherit;
  font-size: 10px;
  color: var(--launcher-text-muted);
  border: 1px solid var(--launcher-border);
  border-radius: 4px;
  padding: 1px 5px;
  background: var(--frond-capsule-bg-elevated, var(--launcher-bg-elevated));
}
</style>
