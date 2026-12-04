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
      <button class="launcher-footer-btn primary" @mousedown.prevent="$emit('run')">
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
  padding: 7px 12px;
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
  height: 29px;
  border: 1px solid var(--launcher-border);
  background: var(--launcher-input-bg);
  color: var(--launcher-text-dim);
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  padding: 0 9px;
  border-radius: 7px;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04);
  transition: all 0.1s ease;
  box-sizing: border-box;
}

.launcher-footer-btn:hover {
  background: var(--launcher-result-hover);
  color: var(--launcher-text);
}

.launcher-footer-btn.primary {
  border-color: color-mix(in srgb, var(--launcher-selected-indicator) 34%, transparent);
  background: var(--launcher-selected-bg);
  color: var(--launcher-text);
}

.launcher-footer-btn kbd {
  display: inline-flex;
  height: 18px;
  min-width: 18px;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--keycap-border);
  border-radius: 4px;
  background: var(--keycap-bg);
  box-shadow: var(--shadow-key);
  color: var(--keycap-text);
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 600;
}
</style>
