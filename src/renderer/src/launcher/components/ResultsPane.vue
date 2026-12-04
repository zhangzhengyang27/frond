<template>
  <div class="launcher-body">
    <div
      id="launcher-result-list"
      class="launcher-results"
      role="listbox"
      aria-label="搜索结果"
      :class="{ 'has-detail': detail || detailLoading || linkPreview }"
    >
      <template v-for="group in groups" :key="group.label">
        <!-- listbox 的直接子节点只允许 option / group：可见的分组标题挂在 group 的
             aria-label 上，视觉那份 aria-hidden，否则读屏会把标题当一条「空选项」念 -->
        <div role="group" :aria-label="group.label">
          <div class="launcher-section-label" aria-hidden="true">{{ group.label }}</div>
          <div
            v-for="slotItem in group.items"
            :id="`launcher-opt-${slotItem.index}`"
            :key="slotItem.item.entry.key"
            class="launcher-result"
            :data-index="slotItem.index"
            role="option"
            :aria-selected="slotItem.index === selectedIndex"
            :class="{ selected: slotItem.index === selectedIndex }"
            @mouseenter="$emit('update:selectedIndex', slotItem.index)"
            @mousedown.prevent="$emit('run', slotItem.item.entry)"
          >
            <div class="launcher-result-icon" :style="{ background: iconBg(slotItem.item.entry) }">
              <img
                v-if="faviconOf(slotItem.item.entry)"
                class="launcher-result-favicon"
                :src="`image://${encodeURI(faviconOf(slotItem.item.entry) ?? '')}`"
                alt=""
              />
              <AppIcon
                v-else
                :icon="slotItem.item.entry.icon"
                :size="16"
                class="launcher-result-icon-svg"
              />
            </div>
            <div class="launcher-result-text">
              <div class="launcher-result-title">
                <template v-if="highlightParts(slotItem.item)"
                  >{{ highlightParts(slotItem.item)!.before
                  }}<span class="hl">{{ highlightParts(slotItem.item)!.hit }}</span
                  >{{ highlightParts(slotItem.item)!.after }}
                </template>
                <template v-else>{{ slotItem.item.entry.title }}</template>
                <span v-if="slotItem.item.entry.subtitle" class="launcher-result-subtitle">{{
                  slotItem.item.entry.subtitle
                }}</span>
              </div>
            </div>
            <div class="launcher-result-meta">
              <span v-if="slotItem.item.entry.badge" class="launcher-result-badge">{{
                slotItem.item.entry.badge
              }}</span>
              <!-- 数字徽标只发前 10 条（V3：Raycast 语义，1-9 + 0）；纯键盘提示，不进朗读 -->
              <span v-if="slotItem.index < 10" class="launcher-result-quick" aria-hidden="true">{{
                slotItem.index < 9 ? slotItem.index + 1 : 0
              }}</span>
            </div>
          </div>
        </div>
      </template>
    </div>
    <!-- 结果数播报：读屏用户得知道「敲了这半句，还剩几条」，否则只能一条条听 -->
    <p class="launcher-sr-only" aria-live="polite" data-testid="results-announce">
      {{ announcement }}
    </p>
    <!-- 右侧详情面板（Raycast List-Detail）；B3 起链接类条目顶部多一张预览卡 -->
    <div
      v-if="detail || linkPreview"
      class="launcher-detail"
      data-testid="detail-panel"
      role="region"
      aria-label="详情"
      aria-live="polite"
    >
      <LinkPreviewCard v-if="linkPreview" :preview="linkPreview" />
      <DetailPanel
        v-if="detail"
        :title="detail.title"
        :content="detail.content"
        :format="detail.format"
      />
    </div>
    <!-- 异步详情占位：宽度先占住，避免内容到达时结果列表跳一下 -->
    <div
      v-else-if="detailLoading || linkPreviewLoading"
      class="launcher-detail"
      data-testid="detail-loading"
    >
      <div class="launcher-detail-loading-text">读取详情…</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '@components/AppIcon.vue'
import type { CommandEntry } from '@shared/commands'
import type { CommandDetail } from '@shared/commandRegistry'
import type { LinkPreview } from '@shared/linkPreview'
import type { ScoredEntry } from '@shared/search'
import type { ResultGroup } from '../composables/launcherInteractions'
import DetailPanel from './DetailPanel.vue'
import LinkPreviewCard from './LinkPreviewCard.vue'

/** 结果列表 + 详情面板（List-Detail）；C3 第三刀自 LauncherApp 抽出 */
const props = defineProps<{
  groups: ResultGroup<ScoredEntry>[]
  selectedIndex: number
  detail: CommandDetail | null
  detailLoading: boolean
  /** B3：选中 link 类条目时抓到的预览；null 表示当前项没有预览 */
  linkPreview: LinkPreview | null
  linkPreviewLoading: boolean
  iconBg: (entry: CommandEntry) => string
  faviconOf: (entry: CommandEntry) => string | null
  highlightParts: (item: ScoredEntry) => { before: string; hit: string; after: string } | null
}>()
defineEmits<{
  (e: 'update:selectedIndex', index: number): void
  (e: 'run', entry: CommandEntry): void
}>()

/** 朗读用结果数：只在数量变化时变文本，避免被 aria-live 反复打断 */
const announcement = computed(() => {
  const total = props.groups.reduce((n, g) => n + g.items.length, 0)
  return total === 0 ? '无结果' : `共 ${total} 个结果`
})
</script>

<style scoped>
.launcher-body {
  flex: 1;
  display: flex;
  overflow: hidden;
}

.launcher-results {
  flex: 1;
  overflow-y: auto;
  padding: 4px 0;
  min-width: 0;
}

.launcher-results.has-detail {
  border-right: 1px solid var(--launcher-hairline);
}

.launcher-detail {
  width: var(--launcher-detail-width);
  flex-shrink: 0;
  overflow: hidden;
  background: var(--frond-capsule-bg-elevated, var(--launcher-bg-elevated));
}

.launcher-detail-loading-text {
  padding: 16px;
  font-size: 12px;
  color: var(--launcher-text-muted);
}

.launcher-section-label {
  padding: var(--frond-section-gap, 8px) 16px 4px;
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--launcher-text-faint);
}

/* 只给读屏看的结果数播报；不做 display:none —— 那样连朗读一起没了 */
.launcher-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}

.launcher-result {
  position: relative;
  display: flex;
  align-items: center;
  gap: 11px;
  margin: 1px 6px;
  /* 密度档（P-6 Compact Mode）由根元素上的 CSS 变量给；这里的兜底值就是 comfortable */
  padding: var(--frond-row-pad-y, 7px) 10px;
  min-height: var(--frond-row-min-h, 38px);
  box-sizing: border-box;
  border: 1px solid transparent;
  border-radius: 8px;
  cursor: pointer;
  transition:
    background 0.12s ease,
    border-color 0.12s ease;
}

.launcher-result::before {
  position: absolute;
  top: 8px;
  bottom: 8px;
  left: 3px;
  width: 2px;
  border-radius: 2px;
  background: var(--launcher-selected-indicator);
  box-shadow: 0 0 10px var(--launcher-selected-indicator);
  content: '';
  opacity: 0;
}

.launcher-result:hover {
  background: var(--launcher-result-hover);
}

.launcher-result.selected {
  border-color: color-mix(in srgb, var(--launcher-selected-indicator) 28%, transparent);
  background: var(--launcher-selected-bg);
}

.launcher-result.selected::before {
  opacity: 1;
}

.launcher-result-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  border-radius: 6px;
  color: rgb(255 255 255);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.24),
    0 1px 2px rgba(0, 0, 0, 0.18);
}

.launcher-result-icon-svg {
  filter: brightness(0) invert(1);
}

.launcher-result-favicon {
  width: 18px;
  height: 18px;
  object-fit: contain;
  border-radius: 4px;
}

.launcher-result-text {
  flex: 1;
  min-width: 0;
}

.launcher-result-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--launcher-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.launcher-result-title .hl {
  color: var(--launcher-accent);
  font-weight: 600;
}

.launcher-result-subtitle {
  font-size: 12px;
  color: var(--launcher-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  /* 可收缩 + min-width:0：空间不足时副标题先出自己的省略号；
     flex-shrink:0 时永远收不动，溢出只能被父容器硬切半字（badge 前无省略） */
  flex-shrink: 1;
  min-width: 0;
}

.launcher-result-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.launcher-result-badge {
  border: 1px solid var(--border-subtle);
  border-radius: 999px;
  padding: 1px 6px;
  background: var(--surface-2);
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 500;
  letter-spacing: 0.02em;
  color: var(--text-muted);
}

.launcher-result-quick {
  display: inline-flex;
  width: 20px;
  height: 20px;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--keycap-border);
  border-radius: 5px;
  background: var(--keycap-bg);
  box-shadow: var(--shadow-key);
  color: var(--keycap-text);
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 600;
}

.launcher-result.selected .launcher-result-quick {
  color: var(--launcher-text-dim);
}

/* ── 空态 + Fallback Commands ── */
</style>
