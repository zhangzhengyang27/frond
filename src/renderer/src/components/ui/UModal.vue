<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

/**
 * UModal · 模态弹窗
 * - Teleport 到 body，遮罩 + 居中面板
 * - ESC 关闭、遮罩点击关闭（closeOnOverlay）
 * - v-model 控制显隐，带 Raycast 式缩放入场动画
 */
interface Props {
  modelValue: boolean
  title?: string
  size?: 'sm' | 'md' | 'lg'
  /** 点击遮罩是否关闭 */
  closeOnOverlay?: boolean
  /** ESC 是否关闭 */
  closeOnEsc?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  title: '',
  size: 'md',
  closeOnOverlay: true,
  closeOnEsc: true
})

const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()

const panelRef = ref<HTMLElement | null>(null)

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])'
].join(', ')

let prevFocused: HTMLElement | null = null

const close = (): void => {
  emit('update:modelValue', false)
}

// 外点关闭：以派发时固定的 composedPath 判定——contains() 查的是活体 DOM，
// 面板内按钮的 handler 可能在同一次派发里改掉 DOM（如 v-if 卸载）造成误判外点
const onOverlayClick = (e: MouseEvent): void => {
  if (!props.closeOnOverlay) return
  if (panelRef.value && e.composedPath().includes(panelRef.value)) return
  close()
}

const onKeydown = (e: KeyboardEvent): void => {
  if (!props.modelValue) return
  if (e.key === 'Escape' && props.closeOnEsc) {
    close()
    return
  }
  if (e.key !== 'Tab') return
  const panel = panelRef.value
  if (!panel) return
  const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE))
  if (items.length === 0) {
    e.preventDefault()
    return
  }
  const first = items[0]!
  const last = items[items.length - 1]!
  const active = document.activeElement
  if (e.shiftKey && (active === first || active === panel)) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && active === last) {
    e.preventDefault()
    first.focus()
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  if (props.modelValue) prevFocused?.focus?.()
})

// 打开时锁定 body 滚动由外层容器自己保证；聚焦面板并记录来源焦点，关闭时归还
watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      prevFocused = document.activeElement as HTMLElement | null
      requestAnimationFrame(() => panelRef.value?.focus())
    } else {
      prevFocused?.focus?.()
      prevFocused = null
    }
  }
)

const sizeCls: Record<string, string> = {
  sm: 'max-w-sm',
  md: 'max-w-lg',
  lg: 'max-w-2xl'
}
</script>

<template>
  <Teleport to="body">
    <Transition name="umodal">
      <div
        v-if="modelValue"
        class="fixed inset-0 z-[1000] flex items-center justify-center p-6"
        @click="onOverlayClick"
      >
        <div class="absolute inset-0 bg-overlay backdrop-blur-[2px]" aria-hidden="true" />
        <div
          ref="panelRef"
          role="dialog"
          aria-modal="true"
          tabindex="-1"
          class="relative w-full overflow-hidden rounded-xl border border-line-default bg-surface-3 shadow-[var(--shadow-float)] focus:outline-none"
          :class="sizeCls[size]"
        >
          <!-- 顶部 1px 内高光 -->
          <div
            class="pointer-events-none absolute inset-x-0 top-0 h-px bg-glass-highlight"
            aria-hidden="true"
          />
          <header
            v-if="title"
            class="flex items-center justify-between gap-3 border-b border-line-default px-5 py-3.5"
          >
            <h2 class="truncate text-sm font-semibold text-fg-primary">{{ title }}</h2>
            <button
              type="button"
              aria-label="关闭"
              class="rounded-sm p-1 text-fg-muted transition-colors duration-fast hover:bg-surface-hover hover:text-fg-primary focus-visible:shadow-ring-focus focus-visible:outline-none"
              @click="close"
            >
              <svg class="size-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M6 6l12 12M18 6L6 18"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                />
              </svg>
            </button>
          </header>
          <!-- max-height 用内联样式：无 Tailwind 生成管线，任意值类会静默失效
            （B17 家族），此处失效 = 长内容把 footer 顶出屏幕且不可滚 -->
          <div class="overflow-y-auto px-5 py-4" style="max-height: 70vh">
            <slot />
          </div>
          <footer
            v-if="$slots.footer"
            class="flex items-center justify-end gap-2 border-t border-line-default px-5 py-3.5"
          >
            <slot name="footer" />
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
