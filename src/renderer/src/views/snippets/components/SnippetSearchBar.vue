<script setup lang="ts">
import { ref } from 'vue'
import AppIcon from '@components/AppIcon.vue'

/**
 * 片段编辑器 · 搜索条（C3-4，2026-12-02 自 Editor.vue 抽出）
 *
 * 脚本需要 programmatic focus（⌘F 等），所以用 defineExpose 暴露 focus/select，
 * 不把 DOM ref 跨组件传递。
 */
defineProps<{ query: string }>()
const emit = defineEmits<{
  (e: 'update:query', value: string): void
  (e: 'clear'): void
  (e: 'blur'): void
}>()

const inputRef = ref<HTMLInputElement | null>(null)

defineExpose({
  focus: () => inputRef.value?.focus(),
  select: () => inputRef.value?.select()
})
</script>

<template>
  <div class="flex items-center gap-2 border-b border-line-subtle bg-surface-0 px-4 py-2">
    <input
      ref="inputRef"
      :value="query"
      type="text"
      placeholder="搜索…"
      class="h-8 min-w-0 flex-1 rounded-md border border-line-subtle bg-surface-1 px-3 text-[13px] text-fg-primary outline-none transition-all duration-fast focus-visible:border-brand-500/50 focus-visible:shadow-ring-focus"
      @input="emit('update:query', ($event.target as HTMLInputElement).value)"
      @blur="emit('blur')"
      @keydown.esc="emit('clear')"
    />
    <button
      type="button"
      class="flex size-8 shrink-0 items-center justify-center rounded-md text-fg-tertiary transition-colors duration-fast hover:bg-surface-hover hover:text-fg-primary"
      @click="emit('clear')"
    >
      <AppIcon icon="ri-close-line" :size="16" />
    </button>
  </div>
</template>
