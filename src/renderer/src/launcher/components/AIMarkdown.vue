/** * AI 消息 / 动作结果的 Markdown 渲染。 * * 与 DetailPanel 同一套安全口径：marked 解析 →
sanitize-html 白名单。 *
区别是把代码块样式收在组件内，并拦截链接点击走系统浏览器（避免胶囊窗内导航）。 */
<template>
  <!-- eslint-disable-next-line vue/no-v-html -- html 经 marked → sanitize-html 白名单清洗，事件属性/脚本不在白名单 -->
  <div class="ai-markdown" @click="onClick" v-html="html" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { marked } from 'marked'
import sanitizeHtml from '@renderer/utils/sanitize-html-wrapper'

const props = defineProps<{ content: string }>()

const html = computed(() => {
  if (!props.content) return ''
  const raw = marked.parse(props.content, { async: false })
  return sanitizeHtml(raw, {
    allowedTags: [
      ...sanitizeHtml.defaults.allowedTags,
      'img',
      'del',
      'table',
      'thead',
      'tbody',
      'tr',
      'th',
      'td'
    ],
    allowedAttributes: {
      a: ['href', 'title', 'target', 'rel'],
      img: ['src', 'alt', 'width', 'height'],
      code: ['class'],
      pre: ['class'],
      th: ['align'],
      td: ['align']
    },
    allowedSchemes: ['http', 'https'],
    transformTags: {
      a: sanitizeHtml.simpleTransform('a', { target: '_blank', rel: 'noopener noreferrer' })
    }
  })
})

function onClick(event: MouseEvent): void {
  const target = event.target as HTMLElement | null
  const anchor = target?.closest('a')
  if (!anchor) return
  event.preventDefault()
  const href = anchor.getAttribute('href')
  if (href) void window.api.system.openExternal(href)
}
</script>

<style scoped>
.ai-markdown {
  font-size: 12px;
  line-height: 1.65;
  color: var(--launcher-text);
  overflow-wrap: anywhere;
}

.ai-markdown :deep(p) {
  margin: 0 0 8px;
}

.ai-markdown :deep(p:last-child) {
  margin-bottom: 0;
}

.ai-markdown :deep(h1),
.ai-markdown :deep(h2),
.ai-markdown :deep(h3) {
  margin: 12px 0 6px;
  color: var(--launcher-text);
  font-weight: 600;
  line-height: 1.35;
}

.ai-markdown :deep(h1) {
  font-size: 16px;
}

.ai-markdown :deep(h2) {
  font-size: 14px;
}

.ai-markdown :deep(h3) {
  font-size: 13px;
}

.ai-markdown :deep(ul),
.ai-markdown :deep(ol) {
  margin: 4px 0 8px;
  padding-left: 20px;
}

.ai-markdown :deep(li) {
  margin: 2px 0;
}

.ai-markdown :deep(code) {
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Consolas, monospace);
  font-size: 11px;
  padding: 1px 4px;
  border-radius: 4px;
  background: var(--launcher-bg-elevated);
  color: var(--launcher-text);
}

.ai-markdown :deep(pre) {
  margin: 6px 0 10px;
  padding: 9px 10px;
  border: 1px solid var(--launcher-border);
  border-radius: 7px;
  background: var(--launcher-bg-elevated);
  overflow-x: auto;
}

.ai-markdown :deep(pre code) {
  padding: 0;
  background: transparent;
  font-size: 11px;
  line-height: 1.55;
}

.ai-markdown :deep(blockquote) {
  margin: 6px 0;
  padding: 2px 0 2px 10px;
  border-left: 2px solid var(--launcher-border);
  color: var(--launcher-text-muted);
}

.ai-markdown :deep(a) {
  color: var(--launcher-accent);
  text-decoration: none;
}

.ai-markdown :deep(a:hover) {
  text-decoration: underline;
}

.ai-markdown :deep(table) {
  width: 100%;
  border-collapse: collapse;
  margin: 6px 0 10px;
  font-size: 11px;
}

.ai-markdown :deep(th),
.ai-markdown :deep(td) {
  border: 1px solid var(--launcher-border);
  padding: 4px 6px;
  text-align: left;
}

.ai-markdown :deep(th) {
  background: var(--launcher-bg-elevated);
  font-weight: 600;
}
</style>
