<template>
  <div class="link-preview" data-testid="link-preview">
    <img
      v-if="preview.imagePath && !imageFailed"
      class="link-preview-image"
      :src="`image://${encodeURI(preview.imagePath)}`"
      alt=""
      @error="imageFailed = true"
    />
    <div class="link-preview-body">
      <div class="link-preview-site">
        <span class="link-preview-dot" aria-hidden="true" />
        {{ preview.siteName || hostOf(preview.url) }}
      </div>
      <div class="link-preview-title">{{ preview.title || hostOf(preview.url) }}</div>
      <p v-if="preview.description" class="link-preview-desc">{{ preview.description }}</p>
      <p v-if="preview.status === 'error'" class="link-preview-note">这个站点没能抓取预览</p>
      <p v-else-if="preview.status === 'empty'" class="link-preview-note">页面没有提供预览信息</p>
      <p class="link-preview-url">{{ preview.url }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import type { LinkPreview } from '@shared/linkPreview'

/** B3 右侧详情面板顶部的链接预览卡（OG 图 + 标题 + 摘要） */
const props = defineProps<{ preview: LinkPreview }>()

const imageFailed = ref(false)
watch(
  () => props.preview.imagePath,
  () => {
    imageFailed.value = false
  }
)

function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}
</script>

<style scoped>
.link-preview {
  border: 1px solid var(--launcher-border);
  border-radius: 10px;
  overflow: hidden;
  background: var(--launcher-bg-elevated);
  margin-bottom: 12px;
}

.link-preview-image {
  display: block;
  width: 100%;
  max-height: 148px;
  object-fit: cover;
  background: var(--launcher-bg-elevated);
}

.link-preview-body {
  padding: 10px 12px 12px;
}

.link-preview-site {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--launcher-text-dim);
  text-transform: lowercase;
}

.link-preview-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--text-brand);
  flex: none;
}

.link-preview-title {
  margin-top: 4px;
  font-size: 14px;
  font-weight: 600;
  color: var(--launcher-text);
  /* 长标题最多两行，别把详情正文挤下去 */
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.link-preview-desc {
  margin: 6px 0 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--launcher-text-dim);
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.link-preview-note {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--launcher-text-dim);
}

.link-preview-url {
  margin: 8px 0 0;
  font-size: 11px;
  color: var(--launcher-text-dim);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
