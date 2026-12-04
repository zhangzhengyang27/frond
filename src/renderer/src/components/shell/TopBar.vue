<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import AppIcon from '@components/AppIcon.vue'
import UTooltip from '../ui/UTooltip.vue'
import { useCommandPalette } from '../../composables/useCommandPalette'
import { useTheme } from '../../composables/useTheme'

const router = useRouter()
import { useSettingsModal } from '@composables/useSettingsModal'
const palette = useCommandPalette()
const { setTheme } = useTheme()

const goSettings = (): void => {
  // B58 后续：设置在主窗内 = 模态浮层（不再路由跳转，避免「迷路在设置页」）
  useSettingsModal().open()
}

const goAbout = (): void => {
  router.push('/about').catch(() => {
    /* ignore */
  })
}

const openCommandPalette = (): void => {
  palette.open()
}

/* 主题快捷切换：读当前视觉状态（classList），而不是 theme ref
   —— theme ref 在 auto 模式下不反映实际明暗 */
const isDarkNow = (): boolean => document.documentElement.classList.contains('dark')

const themeIcon = computed(() => (isDarkNow() ? 'sun-line' : 'moon-line'))

const toggleTheme = (): void => {
  void setTheme(isDarkNow() ? 'light' : 'dark')
}
</script>

<template>
  <header
    class="FrondTopBar relative z-20 flex h-[var(--shell-topbar-h)] shrink-0 items-center justify-between border-b border-line-subtle bg-glass-bg px-4 backdrop-blur-[var(--glass-blur)]"
  >
    <!-- 顶部 1px 内高光 + 底部红色品牌标点 -->
    <div
      class="pointer-events-none absolute inset-x-0 top-0 h-px bg-glass-highlight"
      aria-hidden="true"
    />
    <div
      class="pointer-events-none absolute bottom-0 left-0 h-px w-28 bg-gradient-to-r from-[var(--ray-red)] to-transparent opacity-70"
      aria-hidden="true"
    />

    <!-- 左：品牌标记 + 名称 -->
    <div class="flex min-w-0 items-center gap-3 select-none">
      <span class="brand-mark" aria-hidden="true">
        <span class="brand-mark-stripe" />
        <span class="brand-mark-letter">F</span>
      </span>
      <span class="flex min-w-0 flex-col leading-none">
        <span class="text-[15px] font-semibold tracking-[0.02em] text-fg-primary">Frond</span>
        <span class="mt-1 text-[9px] font-medium uppercase tracking-[0.18em] text-fg-muted"
          >Command Deck</span
        >
      </span>
    </div>

    <!-- 中：命令面板入口（⌘K）—— 独立浮层，不挤占两侧 -->
    <button
      type="button"
      class="group absolute left-1/2 top-1/2 flex h-8 w-[min(420px,38vw)] -translate-x-1/2 -translate-y-1/2 items-center gap-2.5 rounded-full border border-line-default bg-surface-1/80 px-3.5 text-xs text-fg-muted shadow-[var(--shadow-key)] backdrop-blur-sm transition-all duration-normal hover:border-line-strong hover:text-fg-secondary focus-visible:shadow-ring-focus focus-visible:outline-none"
      @click="openCommandPalette"
    >
      <AppIcon icon="search" :size="14" class="shrink-0 text-fg-tertiary" />
      <span class="flex-1 truncate text-left">搜索模块、跳转、命令…</span>
      <kbd class="keycap">⌘K</kbd>
    </button>

    <!-- 右：Quick AI + 主题 + 设置 + 关于 -->
    <div class="flex items-center gap-1">
      <button
        type="button"
        class="hidden h-8 items-center gap-2 rounded-full border border-line-default bg-surface-1 px-3 text-[11px] font-medium text-fg-secondary transition-all hover:border-line-strong hover:text-fg-primary focus-visible:shadow-ring-focus focus-visible:outline-none lg:flex"
        @click="openCommandPalette"
      >
        <span
          class="size-1.5 rounded-full bg-[var(--ray-green)] shadow-[0_0_8px_var(--ray-green)]"
        />
        Quick AI
        <kbd class="keycap">⇥</kbd>
      </button>
      <UTooltip content="切换主题" position="bottom">
        <button
          type="button"
          class="flex h-8 w-8 items-center justify-center rounded-md text-fg-secondary transition-colors hover:bg-surface-hover hover:text-fg-primary focus-visible:shadow-ring-focus focus-visible:outline-none"
          aria-label="切换主题"
          @click="toggleTheme"
        >
          <AppIcon :icon="themeIcon" :size="17" />
        </button>
      </UTooltip>
      <UTooltip content="设置" position="bottom">
        <button
          type="button"
          class="flex h-8 w-8 items-center justify-center rounded-md text-fg-secondary transition-colors hover:bg-surface-hover hover:text-fg-primary focus-visible:shadow-ring-focus focus-visible:outline-none"
          aria-label="设置"
          @click="goSettings"
        >
          <AppIcon icon="settings-3-line" :size="17" />
        </button>
      </UTooltip>
      <UTooltip content="关于" position="bottom">
        <button
          type="button"
          class="flex h-8 w-8 items-center justify-center rounded-md text-fg-secondary transition-colors hover:bg-surface-hover hover:text-fg-primary focus-visible:shadow-ring-focus focus-visible:outline-none"
          aria-label="关于"
          @click="goAbout"
        >
          <AppIcon icon="information-line" :size="17" />
        </button>
      </UTooltip>
    </div>
  </header>
</template>

<style scoped>
.brand-mark {
  position: relative;
  display: inline-flex;
  width: 28px;
  height: 28px;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border-radius: 7px;
  background: linear-gradient(135deg, rgba(255, 255, 255, 0.22), transparent 55%), var(--ray-red);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.35),
    0 4px 14px rgba(255, 99, 99, 0.32);
}

.brand-mark-stripe {
  position: absolute;
  inset: -8px -14px auto auto;
  width: 34px;
  height: 68px;
  transform: rotate(28deg);
  background: rgba(0, 0, 0, 0.14);
}

.brand-mark-letter {
  position: relative;
  z-index: 1;
  font-size: 14px;
  font-weight: 700;
  line-height: 1;
  color: rgb(255 255 255);
  letter-spacing: 0.01em;
}
</style>
