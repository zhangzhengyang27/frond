import { describe, it, expect } from 'vitest'
import { formatFrontmostContext } from '../ai'

/**
 * 前台上下文格式化（P-4⑤）：AI 页预览与主进程 system 前缀共用这一句。
 * 只测纯函数；真正的 osascript 读取在 main/utils/__tests__/screenAwareness.test.ts。
 */
describe('formatFrontmostContext', () => {
  it('应用名 + 窗口标题', () => {
    expect(
      formatFrontmostContext({
        ok: true,
        appName: 'Safari',
        windowTitle: 'Frond × Raycast — Safari'
      })
    ).toBe('【当前前台】Safari · Frond × Raycast — Safari')
  })

  it('只有应用名时不带分隔点', () => {
    expect(
      formatFrontmostContext({ ok: true, appName: 'Finder', windowTitle: null })
    ).toBe('【当前前台】Finder')
  })

  it('空上下文返回空串（不生成「未知应用」噪音）', () => {
    expect(
      formatFrontmostContext({ ok: false, appName: null, windowTitle: null, error: 'failed' })
    ).toBe('')
  })
})
