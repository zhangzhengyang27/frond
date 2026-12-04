// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { resolveIsDark } from '../useAppDark'

describe('useAppDark / resolveIsDark', () => {
  it('显式 dark 恒为深色，不受系统偏好影响', () => {
    expect(resolveIsDark('dark', false)).toBe(true)
    expect(resolveIsDark('dark', true)).toBe(true)
  })

  it('显式 light 恒为浅色，不受系统偏好影响', () => {
    expect(resolveIsDark('light', false)).toBe(false)
    expect(resolveIsDark('light', true)).toBe(false)
  })

  it('auto 才跟随系统偏好', () => {
    expect(resolveIsDark('auto', false)).toBe(false)
    expect(resolveIsDark('auto', true)).toBe(true)
  })
})
