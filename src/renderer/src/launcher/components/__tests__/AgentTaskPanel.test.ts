// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import AgentTaskPanel from '../AgentTaskPanel.vue'

type EventHandler = (event: unknown) => void

function installApi(): { emit: EventHandler; agentApprove: ReturnType<typeof vi.fn> } {
  let handler: EventHandler = () => {}
  const agentApprove = vi.fn().mockResolvedValue(true)
  ;(window as unknown as { api: Record<string, unknown> }).api = {
    ai: {
      agentRun: vi.fn().mockResolvedValue({ ok: true, taskId: 'task-1' }),
      agentStop: vi.fn().mockResolvedValue(true),
      agentApprove,
      agentTraceList: vi.fn().mockResolvedValue([]),
      agentTraceGet: vi.fn().mockResolvedValue(null),
      agentTraceDelete: vi.fn().mockResolvedValue(true),
      onAgentEvent: (cb: EventHandler) => {
        handler = cb
        return () => {}
      }
    }
  }
  return { emit: (e) => handler(e), agentApprove }
}

describe('WP4-03 Agent UI', () => {
  it('启动任务 → 步骤卡 → 审批卡 → 最终回答', async () => {
    const { emit, agentApprove } = installApi()
    const wrapper = mount(AgentTaskPanel)
    const vm = wrapper.vm as unknown as { start: (p: string) => Promise<boolean> }
    expect(await vm.start('总结我的笔记')).toBe(true)
    await flushPromises()
    expect(wrapper.emitted('running')?.[0]).toEqual([true])

    emit({ taskId: 'task-1', type: 'state', state: 'awaiting_approval' })
    emit({
      taskId: 'task-1',
      type: 'approval',
      callId: 'c1',
      tool: 'files.delete',
      title: '删除文件',
      args: { path: 'C:\\a.txt' },
      risk: 'destructive',
      impact: '会删除本地文件'
    })
    await flushPromises()
    expect(wrapper.text()).toContain('需要你确认')
    // destructive 不提供“本工作区总是允许”，只剩 允许一次 / 拒绝
    const buttons = wrapper.findAll('.agent-approval-actions button')
    expect(buttons).toHaveLength(2)
    expect(buttons[1]!.text()).toContain('拒绝')
    await buttons[0]!.trigger('mousedown')
    await flushPromises()
    expect(agentApprove).toHaveBeenCalledWith('task-1', 'c1', 'allow_once')

    emit({
      taskId: 'task-1',
      type: 'step',
      step: {
        index: 1,
        tool: 'notes.search',
        args: { query: 'x' },
        risk: 'read',
        status: 'ok',
        summary: '找到 2 条',
        startedAt: 1,
        endedAt: 2
      }
    })
    emit({ taskId: 'task-1', type: 'final', answer: '总结完成', traceId: 't1' })
    await flushPromises()
    expect(wrapper.text()).toContain('notes.search')
    expect(wrapper.text()).toContain('总结完成')
    expect(wrapper.emitted('done')?.[0]).toEqual(['总结完成'])
    expect(wrapper.emitted('running')?.at(-1)).toEqual([false])
  })

  it('agentRun 返回前到达的事件不丢失：启动瞬间的降级提示仍会显示', async () => {
    let handler: EventHandler = () => {}
    let resolveRun: (value: { ok: boolean; taskId: string }) => void = () => {}
    ;(window as unknown as { api: Record<string, unknown> }).api = {
      ai: {
        agentRun: vi.fn(
          () =>
            new Promise<{ ok: boolean; taskId: string }>((resolve) => {
              resolveRun = resolve
            })
        ),
        onAgentEvent: (cb: EventHandler) => {
          handler = cb
          return () => {}
        }
      }
    }
    const wrapper = mount(AgentTaskPanel)
    const vm = wrapper.vm as unknown as { start: (p: string) => Promise<boolean> }
    const starting = vm.start('你好')
    // 模拟主进程先 send 事件、invoke 随后才返回 taskId 的时序
    handler({ taskId: 'task-late', type: 'degraded', reason: '当前模型未标记工具调用能力' })
    handler({ taskId: 'task-late', type: 'state', state: 'planning' })
    resolveRun({ ok: true, taskId: 'task-late' })
    expect(await starting).toBe(true)
    await flushPromises()
    expect(wrapper.text()).toContain('当前模型未启用工具调用')
  })

  it('停止按钮调用 agentStop', async () => {
    installApi()
    const wrapper = mount(AgentTaskPanel)
    const vm = wrapper.vm as unknown as { start: (p: string) => Promise<boolean> }
    await vm.start('跑一下')
    await flushPromises()
    const stop = wrapper.findAll('.agent-op').find((b) => b.text() === '停止')
    expect(stop).toBeTruthy()
    await stop!.trigger('mousedown')
    await flushPromises()
    expect(
      (window as unknown as { api: { ai: { agentStop: ReturnType<typeof vi.fn> } } }).api.ai
        .agentStop
    ).toHaveBeenCalledWith('task-1')
  })
})
