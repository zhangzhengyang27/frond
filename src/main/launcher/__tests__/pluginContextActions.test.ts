import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ listPlugins: vi.fn() }))
vi.mock('../pluginStore', () => ({ listPlugins: mocks.listPlugins }))
vi.mock('../../services/LogService', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

import {
  authorizePluginContextAction,
  listPluginContextActions,
  resetPluginContextActionRateLimit
} from '../pluginContextActions'

function plugin(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'issue-helper',
    name: 'Issue Helper',
    enabled: true,
    permissions: ['ai.run'],
    contextActions: [
      {
        id: 'summarize-issue',
        title: '总结 Issue',
        contexts: ['text'],
        prompt: '总结：{{selection}}',
        output: 'preview'
      }
    ],
    installedAt: 1,
    ...overrides
  }
}

describe('插件上下文动作宿主', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetPluginContextActionRateLimit()
    mocks.listPlugins.mockReturnValue([plugin()])
  })

  it('只列出启用的、声明 ai.run 的插件动作', () => {
    mocks.listPlugins.mockReturnValue([
      plugin(),
      plugin({ id: 'no-perm', name: 'No Perm', permissions: [] }),
      plugin({ id: 'disabled', name: 'Disabled', enabled: false })
    ])
    const actions = listPluginContextActions()
    expect(actions).toHaveLength(1)
    expect(actions[0]).toMatchObject({
      pluginId: 'issue-helper',
      pluginName: 'Issue Helper',
      id: 'summarize-issue'
    })
  })

  it('未声明 ai.run 时列表为空（fail closed）', () => {
    mocks.listPlugins.mockReturnValue([plugin({ permissions: ['net'] })])
    expect(listPluginContextActions()).toEqual([])
  })

  it('授权检查插件/动作存在与权限', () => {
    expect(authorizePluginContextAction('issue-helper', 'summarize-issue')).toEqual({ ok: true })
    expect(authorizePluginContextAction('missing', 'x')).toEqual({ ok: false, error: 'unknown' })
    expect(authorizePluginContextAction('issue-helper', 'missing')).toEqual({
      ok: false,
      error: 'unknown'
    })
    mocks.listPlugins.mockReturnValue([plugin({ permissions: [] })])
    expect(authorizePluginContextAction('issue-helper', 'summarize-issue')).toEqual({
      ok: false,
      error: 'permission'
    })
  })

  it('每插件每分钟最多 8 次，第 9 次拒绝', () => {
    for (let i = 0; i < 8; i++) {
      expect(authorizePluginContextAction('issue-helper', 'summarize-issue').ok).toBe(true)
    }
    expect(authorizePluginContextAction('issue-helper', 'summarize-issue')).toEqual({
      ok: false,
      error: 'rate-limit'
    })
  })
})
