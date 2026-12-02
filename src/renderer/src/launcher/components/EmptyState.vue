<template>
  <div class="launcher-empty">
    <div class="launcher-empty-text">没有找到「{{ query }}」相关结果</div>
    <div class="launcher-fallback-list">
      <div
        v-for="(cmd, i) in commands"
        :key="cmd.id"
        class="launcher-fallback-item"
        :class="{
          selected: i === selectedIndex,
          'ai-emphasis': cmd.id === 'fallback:ai'
        }"
        @mouseenter="$emit('update:selectedIndex', i)"
        @mousedown.prevent="$emit('run', cmd)"
      >
        <AppIcon :icon="cmd.icon" :size="16" class="launcher-fallback-icon" />
        <div class="launcher-fallback-text">
          <div class="launcher-fallback-title">{{ cmd.title }}</div>
          <div class="launcher-fallback-subtitle">{{ cmd.subtitle }}</div>
        </div>
        <span v-if="cmd.badge" class="launcher-fallback-badge">{{ cmd.badge }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import AppIcon from '@components/AppIcon.vue'
import type { FallbackCommand } from '@shared/fallbackCommands'

/** 空态 + Fallback Commands（C3 第三刀自 LauncherApp 抽出） */
defineProps<{
  query: string
  commands: FallbackCommand[]
  selectedIndex: number
}>()
defineEmits<{
  (e: 'update:selectedIndex', index: number): void
  (e: 'run', cmd: FallbackCommand): void
}>()
</script>

<style scoped>
.launcher-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  justify-content: flex-start;
  gap: 10px;
  padding: 16px 12px;
  overflow-y: auto;
}

.launcher-empty-text {
  font-size: 13px;
  color: var(--launcher-text-muted);
  text-align: center;
  padding: 4px 0;
}

.launcher-fallback-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.launcher-fallback-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 8px;
  cursor: pointer;
  transition: background 0.12s;
}

.launcher-fallback-item:hover,
.launcher-fallback-item.selected {
  background: var(--launcher-result-hover);
}

.launcher-fallback-icon {
  color: var(--launcher-text-muted);
  flex-shrink: 0;
}

.launcher-fallback-item.selected .launcher-fallback-icon {
  color: var(--launcher-accent);
}

/* Quick AI 兜底项视觉强调 */
.launcher-fallback-item.ai-emphasis .launcher-fallback-title {
  color: var(--launcher-accent);
}

.launcher-fallback-item.ai-emphasis.selected {
  background: var(--launcher-accent-soft);
}

.launcher-fallback-item.ai-emphasis.selected .launcher-fallback-title {
  color: var(--launcher-accent);
}

.launcher-fallback-text {
  flex: 1;
  min-width: 0;
}

.launcher-fallback-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--launcher-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.launcher-fallback-subtitle {
  font-size: 11px;
  color: var(--launcher-text-muted);
  margin-top: 1px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.launcher-fallback-badge {
  font-size: 10px;
  color: var(--launcher-text-faint);
  background: var(--launcher-badge-bg);
  padding: 2px 6px;
  border-radius: 4px;
  flex-shrink: 0;
}
</style>
