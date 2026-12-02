<script setup lang="ts">
/**
 * 片段编辑器 · 头部与元数据（C3-4，2026-12-02 自 Editor.vue 抽出）
 *
 * 名称、收藏、描述、触发词、标签都在这一条里；校验冲突由父级传入，组件只负责显示。
 */
import type { Snippet, Tag } from '@preload/index.d'
import AppIcon from '@components/AppIcon.vue'
import TagInput from '@components/TagInput.vue'
import UTooltip from '@components/ui/UTooltip.vue'

const props = defineProps<{
  snippet: Snippet | null
  showDescription: boolean
  triggerConflict: string | null
  tags: string[]
  allTags: Tag[]
}>()

const emit = defineEmits<{
  (e: 'update:name', value: string): void
  (e: 'update:description', value: string): void
  (e: 'update:tags', value: string[]): void
  (e: 'create-tag', name: string): void
  (e: 'toggle-favorite'): void
  (e: 'toggle-description'): void
  (e: 'add-content'): void
  (e: 'trash'): void
  (e: 'trigger-input', value: string): void
  (e: 'trigger-change', event: Event): void
}>()

// props 在模板里直接用（snippet/showDescription/triggerConflict/tags/allTags）
void props
</script>

<template>
      <!-- 头部 -->
      <div
        class="flex items-center justify-between border-b border-line-subtle bg-surface-1 px-4 py-3"
      >
        <div class="min-w-0 flex-1">
          <input
            :value="snippet?.name"
            type="text"
            class="w-full border-none bg-transparent p-0 text-lg font-semibold text-fg-primary outline-none placeholder:text-fg-muted"
            placeholder="未命名代码片段"
            @blur="(e) => emit('update:name', (e.target as HTMLInputElement).value)"
          />
        </div>
        <div class="flex shrink-0 items-center gap-1">
          <UTooltip content="收藏" position="bottom">
            <button
              type="button"
              class="flex size-8 items-center justify-center rounded-md transition-colors duration-fast"
              :class="
                snippet?.isFavorites
                  ? 'bg-warning/10 text-warning'
                  : 'text-fg-tertiary hover:bg-surface-hover hover:text-fg-primary'
              "
              @click="emit('toggle-favorite')"
            >
              <AppIcon :icon="snippet?.isFavorites ? 'ri-star-fill' : 'ri-star-line'" :size="17" />
            </button>
          </UTooltip>
          <UTooltip content="添加描述" position="bottom">
            <button
              type="button"
              class="flex size-8 items-center justify-center rounded-md transition-colors duration-fast"
              :class="
                showDescription
                  ? 'bg-brand-500/10 text-fg-brand'
                  : 'text-fg-tertiary hover:bg-surface-hover hover:text-fg-primary'
              "
              @click="showDescription = !showDescription"
            >
              <AppIcon icon="ri-text" :size="17" />
            </button>
          </UTooltip>
          <UTooltip content="添加代码块" position="bottom">
            <button
              type="button"
              class="flex size-8 items-center justify-center rounded-md text-fg-tertiary transition-colors duration-fast hover:bg-surface-hover hover:text-fg-primary"
              @click="emit('add-content')"
            >
              <AppIcon icon="ri-add-line" :size="17" />
            </button>
          </UTooltip>
          <UTooltip content="移入回收站" position="bottom">
            <button
              type="button"
              data-testid="snippet-trash"
              class="flex size-8 items-center justify-center rounded-md text-fg-tertiary transition-colors duration-fast hover:bg-surface-hover hover:text-fg-danger"
              @click="emit('trash')"
            >
              <AppIcon icon="ri-delete-bin-line" :size="17" />
            </button>
          </UTooltip>
        </div>
      </div>

      <!-- 文本扩展触发词（M5.1）：任意应用中键入即展开为片段内容 -->
      <div class="border-b border-line-subtle bg-surface-0 px-4 py-2">
        <div class="flex items-center gap-2">
          <AppIcon icon="flashlight-line" :size="14" class="shrink-0 text-fg-muted" />
          <input
            :value="snippet?.trigger || ''"
            type="text"
            class="w-40 shrink-0 rounded-md border border-line-subtle bg-surface-1 px-2 py-1 font-mono text-xs text-fg-primary outline-none focus:border-brand-500/40"
            :class="triggerConflict ? 'border-danger/60' : ''"
            placeholder="触发词，如 ;sig"
            spellcheck="false"
            data-testid="snippet-trigger-input"
            @input="emit('trigger-input', ($event.target as HTMLInputElement).value)"
            @change="emit('trigger-change', $event)"
          />
          <span class="min-w-0 flex-1 truncate text-[11px] text-fg-tertiary">
            在任意应用键入触发词再按空格/回车即展开第一块内容；占位符
            <code class="font-mono">{date}</code>
            <code class="font-mono">{time}</code>
            <code class="font-mono">{datetime}</code>
            <code class="font-mono">{clipboard}</code>
            <code class="font-mono">{cursor}</code>（展开后光标落此）、
            <code v-pre class="font-mono">{{ 参数名 }}</code>
            展开时询问；需在启动器管理页开启
          </span>
        </div>
        <p
          v-if="triggerConflict"
          class="mb-0 mt-1.5 text-[11px] text-danger"
          data-testid="trigger-conflict"
        >
          与片段「{{ triggerConflict }}」的触发词重复，扩展时只有其中一个会生效
        </p>
      </div>

      <!-- 描述区域 -->
      <div
        v-if="showDescription || snippet?.description"
        class="border-b border-line-subtle bg-surface-0 px-4 py-2.5"
      >
        <textarea
          :value="snippet?.description || ''"
          class="max-h-[200px] min-h-[60px] w-full resize-none border-none bg-transparent font-sans text-[13px] leading-relaxed text-fg-secondary outline-none placeholder:text-fg-muted"
          placeholder="添加描述…"
          @blur="(e) => emit('update:description', (e.target as HTMLTextAreaElement).value)"
        />
      </div>

      <!-- 标签区域 -->
      <div class="border-b border-line-subtle bg-surface-0 px-4 py-2.5">
        <TagInput
          :model-value="tags"
          :suggestions="allTags"
          @update:model-value="emit('update:tags', $event)"
          @create="emit('create-tag', $event)"
        />
      </div>
</template>
