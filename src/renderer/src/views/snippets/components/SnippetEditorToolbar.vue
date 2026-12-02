<script setup lang="ts">
/**
 * 片段编辑器 · 工具条（C3-4，2026-12-02 自 Editor.vue 抽出）
 *
 * 语言/内容类型、字号、各预览开关、主题/搜索/格式化/复制都在这一条；
 * 具体动作由父级执行，组件只负责触发与高亮。
 */
import AppIcon from '@components/AppIcon.vue'
import USelect from '@components/ui/USelect.vue'
import UTooltip from '@components/ui/UTooltip.vue'
import { SNIPPET_LANGUAGES } from '@shared/snippetLanguages'

defineProps<{
  language: string
  contentType: 'text' | 'rich'
  fontSize: number
  isDark: boolean
  hasPreview: boolean
  hasMarkdown: boolean
  hasJson: boolean
  showPreview: boolean
  showMarkdown: boolean
  showPresentation: boolean
  showJson: boolean
  showScreenshot: boolean
}>()

const emit = defineEmits<{
  (e: 'update:language', value: string): void
  (e: 'update:content-type', value: 'text' | 'rich'): void
  (e: 'decrease-font'): void
  (e: 'increase-font'): void
  (e: 'toggle-preview'): void
  (e: 'toggle-markdown'): void
  (e: 'toggle-presentation'): void
  (e: 'toggle-json'): void
  (e: 'toggle-screenshot'): void
  (e: 'toggle-theme'): void
  (e: 'search'): void
  (e: 'format'): void
  (e: 'copy'): void
}>()

const languageOptions = SNIPPET_LANGUAGES
</script>

<template>
            <!-- 工具条 -->
            <div
              class="flex flex-wrap items-center gap-1.5 border-b border-line-subtle bg-surface-0 px-4 py-2"
            >
              <USelect
                :model-value="language"
                :options="languageOptions"
                class="w-36"
                @update:model-value="emit('update:language', String($event))"
              />

              <USelect
                :model-value="contentType"
                :options="[
                  { label: '纯文本', value: 'text' },
                  { label: '富文本 (HTML)', value: 'rich' }
                ]"
                class="w-36"
                @update:model-value="emit('update:content-type', $event as 'text' | 'rich')"
              />

              <div
                class="flex items-center gap-1 rounded-md border border-line-subtle bg-surface-1 px-1 py-0.5"
              >
                <button
                  type="button"
                  title="减小字体"
                  class="flex size-6 items-center justify-center rounded-sm text-fg-tertiary transition-colors duration-fast hover:bg-surface-hover hover:text-fg-primary"
                  @click="emit('decrease-font')"
                >
                  <AppIcon icon="ri-subtract-line" :size="14" />
                </button>
                <span class="min-w-8 text-center font-mono text-[11px] text-fg-secondary">
                  {{ fontSize }}px
                </span>
                <button
                  type="button"
                  title="增大字体"
                  class="flex size-6 items-center justify-center rounded-sm text-fg-tertiary transition-colors duration-fast hover:bg-surface-hover hover:text-fg-primary"
                  @click="emit('increase-font')"
                >
                  <AppIcon icon="ri-add-line" :size="14" />
                </button>
              </div>

              <div class="mx-1 h-5 w-px bg-line-subtle" />

              <UTooltip content="代码预览" position="bottom">
                <button
                  v-if="hasPreview"
                  type="button"
                  class="flex size-8 items-center justify-center rounded-md border transition-colors duration-fast"
                  :class="
                    showPreview
                      ? 'border-brand-500/40 bg-brand-500/10 text-fg-brand'
                      : 'border-transparent text-fg-tertiary hover:bg-surface-hover hover:text-fg-primary'
                  "
                  @click="emit('toggle-preview')"
                >
                  <AppIcon icon="ri-eye-line" :size="16" />
                </button>
              </UTooltip>
              <UTooltip content="Markdown 预览" position="bottom">
                <button
                  v-if="hasMarkdown"
                  type="button"
                  class="flex size-8 items-center justify-center rounded-md border transition-colors duration-fast"
                  :class="
                    showMarkdown
                      ? 'border-brand-500/40 bg-brand-500/10 text-fg-brand'
                      : 'border-transparent text-fg-tertiary hover:bg-surface-hover hover:text-fg-primary'
                  "
                  @click="emit('toggle-markdown')"
                >
                  <AppIcon icon="ri-markdown-line" :size="16" />
                </button>
              </UTooltip>
              <UTooltip content="演示模式" position="bottom">
                <button
                  v-if="hasMarkdown"
                  type="button"
                  class="flex size-8 items-center justify-center rounded-md border transition-colors duration-fast"
                  :class="
                    showPresentation
                      ? 'border-brand-500/40 bg-brand-500/10 text-fg-brand'
                      : 'border-transparent text-fg-tertiary hover:bg-surface-hover hover:text-fg-primary'
                  "
                  @click="emit('toggle-presentation')"
                >
                  <AppIcon icon="ri-slideshow-line" :size="16" />
                </button>
              </UTooltip>
              <UTooltip content="JSON 可视化" position="bottom">
                <button
                  v-if="hasJson"
                  type="button"
                  class="flex size-8 items-center justify-center rounded-md border transition-colors duration-fast"
                  :class="
                    showJson
                      ? 'border-brand-500/40 bg-brand-500/10 text-fg-brand'
                      : 'border-transparent text-fg-tertiary hover:bg-surface-hover hover:text-fg-primary'
                  "
                  @click="emit('toggle-json')"
                >
                  <AppIcon icon="ri-node-tree" :size="16" />
                </button>
              </UTooltip>
              <UTooltip content="代码截图" position="bottom">
                <button
                  type="button"
                  class="flex size-8 items-center justify-center rounded-md border transition-colors duration-fast"
                  :class="
                    showScreenshot
                      ? 'border-brand-500/40 bg-brand-500/10 text-fg-brand'
                      : 'border-transparent text-fg-tertiary hover:bg-surface-hover hover:text-fg-primary'
                  "
                  @click="emit('toggle-screenshot')"
                >
                  <AppIcon icon="ri-image-line" :size="16" />
                </button>
              </UTooltip>

              <div class="mx-1 h-5 w-px bg-line-subtle" />

              <UTooltip content="切换主题" position="bottom">
                <button
                  type="button"
                  class="flex size-8 items-center justify-center rounded-md text-fg-tertiary transition-colors duration-fast hover:bg-surface-hover hover:text-fg-primary"
                  @click="emit('toggle-theme')"
                >
                  <AppIcon :icon="isDark ? 'ri-sun-line' : 'ri-moon-line'" :size="16" />
                </button>
              </UTooltip>
              <UTooltip content="搜索 (⌘/Ctrl+F)" position="bottom">
                <button
                  type="button"
                  class="flex size-8 items-center justify-center rounded-md text-fg-tertiary transition-colors duration-fast hover:bg-surface-hover hover:text-fg-primary"
                  @click="emit('search')"
                >
                  <AppIcon icon="ri-search-line" :size="16" />
                </button>
              </UTooltip>
              <UTooltip content="格式化代码 (⌘/Ctrl+Shift+F)" position="bottom">
                <button
                  type="button"
                  class="flex size-8 items-center justify-center rounded-md text-fg-tertiary transition-colors duration-fast hover:bg-surface-hover hover:text-fg-primary"
                  @click="emit('format')"
                >
                  <AppIcon icon="ri-code-s-slash-line" :size="16" />
                </button>
              </UTooltip>
              <UTooltip content="复制" position="bottom">
                <button
                  type="button"
                  class="flex size-8 items-center justify-center rounded-md text-fg-tertiary transition-colors duration-fast hover:bg-surface-hover hover:text-fg-primary"
                  @click="emit('copy')"
                >
                  <AppIcon icon="ri-file-copy-line" :size="16" />
                </button>
              </UTooltip>
            </div>
</template>
