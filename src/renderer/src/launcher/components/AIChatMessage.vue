<template>
  <div class="ai-msg" :class="role">
    <div class="ai-msg-role">{{ role === 'user' ? '我' : 'AI' }}</div>
    <div v-if="role === 'user'" class="ai-msg-content">{{ content }}</div>
    <AIMarkdown v-else :content="content" class="ai-msg-content" :class="{ streaming }" />
    <span v-if="streaming" class="cursor">▋</span>
    <div v-if="role === 'assistant' && showActions && !streaming" class="ai-msg-actions">
      <button type="button" @mousedown.prevent="$emit('copy', content)">复制</button>
      <button type="button" @mousedown.prevent="$emit('save-note', content)">存笔记</button>
      <button v-if="showRegenerate" type="button" @mousedown.prevent="$emit('regenerate')">
        重新生成
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import AIMarkdown from './AIMarkdown.vue'

withDefaults(
  defineProps<{
    role: 'user' | 'assistant'
    content: string
    streaming?: boolean
    showActions?: boolean
    showRegenerate?: boolean
  }>(),
  { streaming: false, showActions: true, showRegenerate: false }
)

defineEmits<{
  copy: [content: string]
  'save-note': [content: string]
  regenerate: []
}>()
</script>

<style scoped>
.ai-msg {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-width: 90%;
}

.ai-msg.user {
  align-self: flex-end;
  align-items: flex-end;
}

.ai-msg.assistant {
  align-self: flex-start;
  align-items: flex-start;
}

.ai-msg-role {
  font-size: 10px;
  color: var(--launcher-text-faint);
  letter-spacing: 0.04em;
}

.ai-msg-content {
  font-size: 13px;
  line-height: 1.6;
  color: var(--launcher-text);
  background: var(--launcher-accent-soft);
  padding: 8px 12px;
  border-radius: 10px;
  white-space: pre-wrap;
  word-break: break-word;
}

.ai-msg.user .ai-msg-content {
  background: var(--launcher-accent);
  color: var(--text-inverse);
}

/* Markdown 自己管块间距，避免 pre-wrap 把标签间换行也渲染成空行 */
.ai-msg-content.ai-markdown {
  white-space: normal;
}

.ai-msg-content.streaming {
  min-height: 20px;
}

.cursor {
  animation: blink 1s step-end infinite;
  opacity: 0.6;
}

@keyframes blink {
  50% {
    opacity: 0;
  }
}

.ai-msg-actions {
  display: flex;
  gap: 4px;
  opacity: 0;
  transition: opacity 0.12s ease;
}

.ai-msg:hover .ai-msg-actions,
.ai-msg-actions:focus-within {
  opacity: 1;
}

.ai-msg-actions button {
  border: 0;
  background: transparent;
  color: var(--launcher-text-faint);
  font-size: 10px;
  padding: 1px 3px;
  border-radius: 4px;
  cursor: pointer;
}

.ai-msg-actions button:hover {
  color: var(--launcher-text);
  background: var(--launcher-bg-elevated);
}
</style>
