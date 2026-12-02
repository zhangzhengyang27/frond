<template>
  <div v-if="visible" class="shortcuts-overlay" @mousedown.prevent="$emit('close')">
    <div class="shortcuts-panel" @mousedown.stop>
      <div class="shortcuts-title">快捷键</div>
      <div class="shortcuts-grid">
        <div class="shortcut-item"><kbd>↑</kbd><kbd>↓</kbd><span>上下选择</span></div>
        <div class="shortcut-item"><kbd>↵</kbd><span>执行命令</span></div>
        <div class="shortcut-item"><kbd>⌘K</kbd><span>动作面板</span></div>
        <div class="shortcut-item"><kbd>⌘1-9</kbd><span>快速打开</span></div>
        <div class="shortcut-item"><kbd>Tab</kbd><span>Quick AI</span></div>
        <div class="shortcut-item"><kbd>⌘⇧Space</kbd><span>划词 Quick AI</span></div>
        <div class="shortcut-item"><kbd>esc</kbd><span>关闭 / 返回</span></div>
        <div class="shortcut-item"><kbd>?</kbd><span>快捷键面板</span></div>
        <div class="shortcut-item"><kbd>⌘C</kbd><span>复制（文件/路径）</span></div>
        <div class="shortcut-item"><kbd>⌘N</kbd><span>新建笔记</span></div>
      </div>
      <div class="shortcuts-hint">按任意键关闭</div>
    </div>
  </div>
</template>

<script setup lang="ts">
/** 快捷键速查面板（阶段5.3）；C3 第一刀从 LauncherApp 抽出，只负责显示与关闭 */
defineProps<{ visible: boolean }>()
defineEmits<{ (e: 'close'): void }>()
</script>

<style scoped>
.shortcuts-overlay {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.25);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 30;
}

.shortcuts-panel {
  background: var(--frond-capsule-bg-elevated, var(--launcher-bg-elevated));
  border: 1px solid var(--launcher-border);
  border-radius: 12px;
  padding: 20px 24px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.2);
  min-width: 320px;
}

.shortcuts-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--launcher-text);
  margin-bottom: 16px;
  text-align: center;
}

.shortcuts-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px 20px;
}

.shortcut-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--launcher-text-dim);
}

.shortcut-item kbd {
  font-family: inherit;
  font-size: 10px;
  color: var(--launcher-text-dim);
  border: 1px solid var(--launcher-border);
  border-radius: 4px;
  padding: 2px 6px;
  background: var(--frond-capsule-bg-elevated, var(--launcher-bg-elevated));
  min-width: 20px;
  text-align: center;
}

.shortcuts-hint {
  margin-top: 16px;
  font-size: 11px;
  color: var(--launcher-text-faint);
  text-align: center;
}
</style>
