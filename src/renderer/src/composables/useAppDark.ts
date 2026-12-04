import { computed, type WritableComputedRef } from 'vue'
import { usePreferredDark } from '@vueuse/core'
import { useTheme, type Theme } from './useTheme'

/** 纯判定：显式 dark，或 auto 且系统偏好深色。 */
export function resolveIsDark(theme: Theme, prefersDark: boolean): boolean {
  return theme === 'dark' || (theme === 'auto' && prefersDark)
}

/**
 * 组件级明暗读口：只反映应用主题（useTheme），不再像 useDark() 那样反向写 html.dark。
 *
 * 背景：VueUse 的 useDark() 默认 auto 会按系统外观重设 documentElement.classList，
 * 在用户显式选了深色时反而把 .dark 摘掉（snippets 编辑器曾因此整页回亮）。
 * 这里用 usePreferredDark() 只读系统偏好，写入统一走 useTheme().setTheme()。
 */
export function useAppDark(): WritableComputedRef<boolean> {
  const { theme, setTheme } = useTheme()
  const prefersDark = usePreferredDark()

  return computed({
    get: () => resolveIsDark(theme.value, prefersDark.value),
    set: (value: boolean) => {
      void setTheme(value ? 'dark' : 'light')
    }
  })
}
