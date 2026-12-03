import { describe, it, expect, vi } from 'vitest'
import { ref } from 'vue'
import type { CommandEntry } from '@shared/commands'
import { useDeepLinkLaunch } from '../useDeepLinkLaunch'

/**
 * B4 深链执行段：把「主进程转交的 key + args」落到一条真命令上。
 *
 * 这里钉的是**决策**，不是界面：查不到就不执行、冷启动要重拉一次、
 * 参数齐了才提交、缺必填就停在槽态。界面那半段归 e2e（launcher.spec 第 3 条）。
 */

function makeEntry(key: string, args?: Array<{ name: string; required?: boolean }>): CommandEntry {
  return {
    key,
    icon: 'terminal',
    title: key,
    subtitle: '',
    badge: '插件',
    acceptsArgs: Boolean(args?.length),
    action: {
      type: 'plugin',
      pluginId: 'com.frond.demo',
      cmd: 'run',
      ...(args
        ? {
            arguments: args.map((a) => ({
              name: a.name,
              placeholder: a.name,
              type: 'text',
              required: a.required === true
            }))
          }
        : {})
    }
  } as unknown as CommandEntry
}

function setup(initial: CommandEntry[], extraAfterLoad: CommandEntry[] = []) {
  const entries = ref<CommandEntry[]>(initial)
  const argValues = ref<string[]>([])
  const loadAllSources = vi.fn(async () => {
    entries.value = [...entries.value, ...extraAfterLoad]
  })
  const exitArgSlots = vi.fn()
  const enterArgSlots = vi.fn((target: CommandEntry) => {
    argValues.value = []
    return target.acceptsArgs === true
  })
  const setArgValue = vi.fn((i: number, v: string) => {
    argValues.value[i] = v
  })
  const submitArgSlots = vi.fn()
  const runEntry = vi.fn()
  const warn = vi.fn()

  const { runDeepLink } = useDeepLinkLaunch({
    entries,
    loadAllSources,
    exitArgSlots,
    enterArgSlots,
    setArgValue,
    submitArgSlots,
    argValues,
    runEntry,
    warn
  })
  return {
    runDeepLink,
    loadAllSources,
    exitArgSlots,
    enterArgSlots,
    setArgValue,
    submitArgSlots,
    runEntry,
    warn,
    argValues
  }
}

describe('useDeepLinkLaunch（frond://run）', () => {
  it('命中的命令直接执行，且先清掉旧槽态', async () => {
    const entry = makeEntry('module:pomodoro')
    const t = setup([entry])
    await expect(t.runDeepLink({ key: 'module:pomodoro', args: {} })).resolves.toBe(true)
    expect(t.exitArgSlots).toHaveBeenCalledTimes(1)
    expect(t.runEntry).toHaveBeenCalledWith(entry)
    expect(t.warn).not.toHaveBeenCalled()
  })

  it('未知 key：重拉一次命令表再查，仍没有就只 log、不执行', async () => {
    const t = setup([])
    await expect(t.runDeepLink({ key: 'module:nope' })).resolves.toBe(false)
    expect(t.loadAllSources).toHaveBeenCalledTimes(1)
    expect(t.runEntry).not.toHaveBeenCalled()
    expect(t.warn).toHaveBeenCalled()
  })

  it('冷启动：命令表是后加载的，重拉后能命中', async () => {
    const late = makeEntry('plugin:com.frond.qrcode:gen')
    const t = setup([], [late])
    await expect(t.runDeepLink({ key: 'plugin:com.frond.qrcode:gen' })).resolves.toBe(true)
    expect(t.loadAllSources).toHaveBeenCalledTimes(1)
    expect(t.runEntry).toHaveBeenCalledWith(late)
  })

  it('带齐必填参数：按 slot.id 填进格子并直接提交', async () => {
    const entry = makeEntry('plugin:demo:search', [
      { name: 'query', required: true },
      { name: 'site' }
    ])
    const t = setup([entry])
    await t.runDeepLink({ key: 'plugin:demo:search', args: { query: 'react', site: 'gh' } })
    expect(t.enterArgSlots).toHaveBeenCalledWith(entry)
    expect(t.setArgValue).toHaveBeenNthCalledWith(1, 0, 'react')
    expect(t.setArgValue).toHaveBeenNthCalledWith(2, 1, 'gh')
    expect(t.submitArgSlots).toHaveBeenCalledTimes(1)
    // 槽态里提交，不能再走 runEntry（那会把刚填好的参数丢掉）
    expect(t.runEntry).not.toHaveBeenCalled()
  })

  it('缺必填：停在槽态等用户补，不许拿半填参数去跑', async () => {
    const entry = makeEntry('plugin:demo:search', [{ name: 'query', required: true }])
    const t = setup([entry])
    await t.runDeepLink({ key: 'plugin:demo:search', args: { other: 'x' } })
    expect(t.enterArgSlots).toHaveBeenCalled()
    expect(t.argValues.value).toEqual([''])
    expect(t.submitArgSlots).not.toHaveBeenCalled()
    expect(t.runEntry).not.toHaveBeenCalled()
  })

  it('空 key 直接忽略（不重拉、不执行）', async () => {
    const t = setup([makeEntry('module:pomodoro')])
    await expect(t.runDeepLink({ key: '   ' })).resolves.toBe(false)
    expect(t.loadAllSources).not.toHaveBeenCalled()
    expect(t.runEntry).not.toHaveBeenCalled()
  })
})
