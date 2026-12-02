<template>
  <div class="ai-context-bar">
    <button
      class="ai-context-toggle"
      :class="{ active: enabled }"
      :disabled="loading"
      title="只读取当前前台应用的名称与窗口标题，不读取内容"
      @mousedown.prevent="toggle"
    >
      <AppIcon icon="layout-top-line" :size="12" />
      <span>附带前台上下文</span>
    </button>
    <span v-if="enabled && contextLine" class="ai-context-preview" :title="contextLine">
      {{ contextLine }}
    </span>
    <span v-else-if="enabled && error === 'accessibility-denied'" class="ai-context-warn">
      需要辅助功能权限
    </span>
    <button
      v-if="enabled && error === 'accessibility-denied'"
      class="ai-context-fix"
      @mousedown.prevent="openAccessibility"
    >
      去授权
    </button>
    <span v-else-if="enabled && error" class="ai-context-warn">读取失败</span>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import AppIcon from '@components/AppIcon.vue'
import { formatFrontmostContext } from '@shared/ai'

/**
 * 前台上下文开关（P-4⑤ 第一层）。
 *
 * 默认关闭；只读应用名 + 窗口标题，不碰剪贴板、不抓屏、不读文档内容。
 * 未授权时给「去授权」入口，而不是显示一个空上下文。
 */
const props = defineProps<{ enabled: boolean }>()
const emit = defineEmits<{
  (e: 'update:enabled', value: boolean): void
  (e: 'update:context', value: string): void
}>()

const contextLine = ref('')
const error = ref<'accessibility-denied' | 'failed' | ''>('')
const loading = ref(false)

async function refresh(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const ctx = await window.api.ai.getFrontmostContext()
    if (ctx.ok) {
      contextLine.value = formatFrontmostContext(ctx)
      emit('update:context', contextLine.value)
      return
    }
    contextLine.value = ''
    emit('update:context', '')
    error.value =
      ctx.needsAccessibility || ctx.error === 'accessibility-denied'
        ? 'accessibility-denied'
        : 'failed'
  } catch {
    contextLine.value = ''
    emit('update:context', '')
    error.value = 'failed'
  } finally {
    loading.value = false
  }
}

function toggle(): void {
  emit('update:enabled', !props.enabled)
}

function openAccessibility(): void {
  void window.api.permissions.openSettings('accessibility')
}

watch(
  () => props.enabled,
  (on) => {
    if (on) {
      void refresh()
      return
    }
    contextLine.value = ''
    error.value = ''
    emit('update:context', '')
  }
)
</script>

<style scoped>
.ai-context-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px 0;
  flex-shrink: 0;
}

.ai-context-toggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border: 1px solid var(--launcher-border);
  border-radius: 999px;
  background: transparent;
  color: var(--launcher-text-dim);
  font-size: 11px;
  cursor: pointer;
}

.ai-context-toggle.active {
  border-color: var(--launcher-accent);
  background: var(--launcher-accent-soft);
  color: var(--launcher-text);
}

.ai-context-toggle:disabled {
  opacity: 0.5;
  cursor: default;
}

.ai-context-preview,
.ai-context-warn {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  color: var(--launcher-text-muted);
}

.ai-context-warn {
  color: var(--launcher-text-dim);
}

.ai-context-fix {
  padding: 0;
  border: none;
  background: transparent;
  color: var(--launcher-accent);
  font-size: 11px;
  cursor: pointer;
}
</style>
