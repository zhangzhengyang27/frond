import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ref } from 'vue'
import type { CommandEntry, FirstPartyPage } from '@shared/commands'
import type { EditingEventSnapshot } from '../useEntryRunner'

const { executeCommand } = vi.hoisted(() => ({ executeCommand: vi.fn() }))
vi.mock('@renderer/utils/commandRunner', () => ({ executeCommand }))

import { useEntryRunner } from '../useEntryRunner'

function makeDeps() {
  return {
    query: ref(''),
    pageStack: ref<FirstPartyPage[]>([]),
    searchBarRef: ref<{ focus: () => void } | null>({ focus: vi.fn() }),
    pageRef: ref<unknown>(null),
    argTarget: ref<CommandEntry | null>(null),
    pluginArgTarget: ref<CommandEntry | null>(null),
    editingEvent: ref<EditingEventSnapshot | null>(null),
    hideWindow: vi.fn(),
    exitArgSlots: vi.fn(),
    pushPage: vi.fn(),
    buildPomodoroDigest: vi.fn(async () => null),
    openQuicklinkArg: vi.fn(),
    openPluginArg: vi.fn(),
    openMcpTool: vi.fn()
  }
}

const entry = (action: Record<string, unknown>, key = 'demo'): CommandEntry =>
  ({ key, title: key, action } as unknown as CommandEntry)

describe('useEntryRunner', () => {
  beforeEach(() => {
    executeCommand.mockReset()
  })

  it('searchQuery 只填回搜索框，不执行命令', async () => {
    const deps = makeDeps()
    const { runEntry } = useEntryRunner(deps)
    await runEntry(entry({ type: 'searchQuery', query: 'react hooks' }))
    expect(deps.query.value).toBe('react hooks')
    expect(deps.searchBarRef.value?.focus).toHaveBeenCalled()
    expect(executeCommand).not.toHaveBeenCalled()
  })

  it('普通命令交给 executeCommand，且胶囊入口 inMainWindow=false', async () => {
    const deps = makeDeps()
    const { runEntry } = useEntryRunner(deps)
    executeCommand.mockResolvedValue(undefined)
    await runEntry(entry({ type: 'system', cmdId: 'lock' }))
    expect(executeCommand).toHaveBeenCalledTimes(1)
    const opts = executeCommand.mock.calls[0]![1] as { inMainWindow: boolean; close: unknown }
    expect(opts.inMainWindow).toBe(false)
    expect(opts.close).toBe(deps.hideWindow)
  })

  it('openFirstParty 会清槽态、压页、清查询词并聚焦搜索框', async () => {
    const deps = makeDeps()
    const { runEntry } = useEntryRunner(deps)
    executeCommand.mockImplementation(async (_entry, opts) => {
      ;(opts as { openFirstParty?: (page: FirstPartyPage) => void }).openFirstParty?.('clips')
    })
    await runEntry(entry({ type: 'firstParty', page: 'clips' }))
    expect(deps.exitArgSlots).toHaveBeenCalled()
    expect(deps.pushPage).toHaveBeenCalledWith('clips')
    expect(deps.query.value).toBe('')
    expect(deps.searchBarRef.value?.focus).toHaveBeenCalled()
  })

  it('plugin 命令清空内联页栈（插件与内联页互斥）', async () => {
    const deps = makeDeps()
    deps.pageStack.value = ['clips']
    deps.query.value = ''
    const { runEntry } = useEntryRunner(deps)
    executeCommand.mockResolvedValue(undefined)
    await runEntry(entry({ type: 'plugin', pluginId: 'demo', path: '/plugin' }))
    expect(deps.pageStack.value).toEqual([])
  })
})
