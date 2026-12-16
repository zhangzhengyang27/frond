import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * WP9 · 启动器键入路径只查索引：Windows 上不 spawn PowerShell 递归兜底。
 * 旧行为每击键都等 PowerShell，实测 e 键 1.5s 仍在变；索引命中/零结果都应在毫秒级返回。
 */
const handlers = new Map<string, (event: unknown, req: unknown) => unknown>()
const queryMock = vi.hoisted(() => ({
  ensureStarted: vi.fn(),
  query: vi.fn(async () => null as unknown)
}))
const execFileMock = vi.hoisted(() =>
  vi.fn(
    (
      _cmd: string,
      _args: string[],
      _opts: Record<string, unknown>,
      _cb: (err: Error | null, stdout: string) => void
    ): void => {}
  )
)

vi.mock('electron', () => ({
  shell: { openPath: vi.fn(), showItemInFolder: vi.fn() },
  ipcMain: {
    handle: (channel: string, fn: (event: unknown, req: unknown) => unknown) => {
      handlers.set(channel, fn)
    }
  }
}))
vi.mock('../../fileIndex/client', () => ({ fileIndexClient: queryMock }))
vi.mock('../../utils/platform', () => ({ isMac: () => false, isWin: () => true }))
vi.mock('child_process', () => ({ execFile: execFileMock }))

import { registerFileSearchIpc } from '../fileSearch'

beforeEach(() => {
  handlers.clear()
  queryMock.query.mockClear()
  execFileMock.mockClear()
  registerFileSearchIpc()
})

const invoke = (req: unknown): Promise<unknown> =>
  handlers.get('find:files')!({}, req) as Promise<unknown>

describe('find:files indexOnly（WP9）', () => {
  it('indexOnly=true：不 spawn PowerShell，索引零结果直接返回空', async () => {
    const res = (await invoke({
      query: 'e',
      limit: 5,
      opts: { mode: 'name', indexOnly: true }
    })) as {
      ok: boolean
      items: unknown[]
      source: string
    }
    expect(res).toMatchObject({ ok: true, items: [], source: 'index' })
    expect(execFileMock).not.toHaveBeenCalled()
    expect(queryMock.query).toHaveBeenCalledWith(['e'], 'name', 5)
  })

  it('不带 indexOnly：保留 Windows 兜底（非启动器路径仍要能搜到文件）', async () => {
    execFileMock.mockImplementation((_cmd, _args, _opts, cb) => cb(null, 'C:\\u\\a.txt|1|0\n'))
    const res = (await invoke({ query: 'notes', limit: 5, opts: { mode: 'name' } })) as {
      source: string
      items: unknown[]
    }
    expect(execFileMock).toHaveBeenCalledTimes(1)
    expect(res.source).toBe('powershell')
  })
})
