<script setup lang="ts">
/**
 * 片段编辑器 · 多代码块标签栏（C3-4，2026-12-02 自 Editor.vue 抽出）
 *
 * 只负责标签的显示与交互（双击重命名、右键菜单、删除）；内容切换与落库仍由父级做。
 */
import type { SnippetContent } from '@preload/index.d'
import AppIcon from '@components/AppIcon.vue'

defineProps<{
  contents: SnippetContent[]
  currentIndex: number
  editingIndex: number | null
}>()

const emit = defineEmits<{
  (e: 'switch', index: number): void
  (e: 'context-menu', event: MouseEvent, index: number): void
  (e: 'start-edit', index: number): void
  (e: 'end-edit'): void
  (e: 'update-label', index: number, label: string): void
  (e: 'remove', index: number): void
}>()
</script>

<template>
      <!-- 代码块标签栏 -->
      <div
        v-if="contents.length > 1"
        class="scrollbar-thin flex items-center gap-1 overflow-x-auto border-b border-line-subtle bg-surface-0 px-4 py-2"
      >
        <div
          v-for="(content, index) in contents"
          :key="content.id || index"
          class="group flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 transition-all duration-fast"
          :class="
            currentIndex === index
              ? 'border-brand-500/40 bg-brand-500/10 text-fg-brand'
              : 'border-transparent text-fg-secondary hover:bg-surface-hover hover:text-fg-primary'
          "
          @click="emit('switch', index)"
          @contextmenu.prevent="(e) => emit('context-menu', e, index)"
        >
          <input
            v-if="editingIndex === index"
            :value="content.label"
            :class="`tab-label-input tab-label-input-${index}`"
            @click.stop
            @blur="
              (e) => {
                emit('update-label', index, (e.target as HTMLInputElement).value)
                emit('end-edit')
              }
            "
            @keydown.esc="emit('end-edit')"
            @keydown.enter="(e) => (e.target as HTMLInputElement).blur()"
          />
          <span v-else class="cursor-text select-none text-xs" @dblclick.stop="emit('start-edit', index)">
            {{ content.label }}
          </span>
          <button
            v-if="contents.length > 1"
            type="button"
            class="flex size-4 items-center justify-center rounded-sm text-fg-muted transition-colors duration-fast hover:bg-surface-active hover:text-fg-primary"
            @click.stop="emit('remove', index)"
          >
            <AppIcon icon="ri-close-line" :size="12" />
          </button>
        </div>
      </div>
</template>

<style scoped>
/* Tab 内联重命名输入框（宽度约束，其余样式走 token） */
.tab-label-input {
  border: none;
  outline: none;
  background: transparent;
  font-size: 12px;
  padding: 0;
  min-width: 60px;
  max-width: 120px;
  color: inherit;
}
</style>
