import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AIChatMessage } from '../../../../shared/ai'
import type { AIAgentEvent } from '../../../../shared/aiAgent'
import type { AIToolSpec } from '../../../../shared/aiTools'
import { ToolRegistry } from '../../tools/registry'
import { AgentTaskManager, type AgentModelReply } from '../runner'

vi.mock('../traceStore', () => ({
  saveAgentTrace: vi.fn(),
  listAgentTraces: vi.fn(() => []),
  getAgentTrace: vi.fn(() => null),
  deleteAgentTrace: vi.fn(() => true)
}))

const readSpec = (name: string): AIToolSpec => ({
  name,
  title: name,
  description: name,
  inputSchema: { type: 'object', properties: { q: { type: 'string' } }, required: ['q'] },
  risk: 'read',
  source: 'builtin'
})

function sink(): {
  send: (channel: string, payload: unknown) => void
  isDestroyed: () => boolean
  events: AIAgentEvent[]
} {
  const events: AIAgentEvent[] = []
  const send = vi.fn((_ch: string, e: unknown) => {
    events.push(e as AIAgentEvent)
  }) as unknown as (channel: string, payload: unknown) => void
  return {
    events,
    send,
    isDestroyed: () => false
  }
}

function waitFinal(events: AIAgentEvent[], timeout = 1000): Promise<AIAgentEvent> {
  return new Promise((resolve, reject) => {
    const start = Date.now()
    const timer = setInterval(() => {
      const hit = events.find((e) => e.type === 'final' || e.type === 'error')
      if (hit) {
        clearInterval(timer)
        resolve(hit)
      } else if (Date.now() - start > timeout) {
        clearInterval(timer)
        reject(new Error('timeout waiting final'))
      }
    }, 5)
  })
}

function waitFor(
  events: AIAgentEvent[],
  pred: (e: AIAgentEvent) => boolean,
  timeout = 1000
): Promise<AIAgentEvent> {
  return new Promise((resolve, reject) => {
    const start = Date.now()
    const timer = setInterval(() => {
      const hit = events.find(pred)
      if (hit) {
        clearInterval(timer)
        resolve(hit)
      } else if (Date.now() - start > timeout) {
        clearInterval(timer)
        reject(new Error('timeout waiting event'))
      }
    }, 5)
  })
}

describe('WP4-02 只读 Agent 环', () => {
  let calls: number
  beforeEach(() => {
    calls = 0
  })

  it('连续调用 3 个只读工具后给出最终回答', async () => {
    const names = ['notes.search', 'snippets.search', 'files.search']
    const reg = new ToolRegistry(
      names.map(readSpec),
      Object.fromEntries(names.map((n) => [n, async () => ({ hit: n })]))
    )
    const model = vi.fn(async (): Promise<AgentModelReply> => {
      calls += 1
      if (calls <= 3) {
        const name = names[calls - 1]!
        return {
          content: '',
          toolCalls: [{ id: `c${calls}`, name, arguments: JSON.stringify({ q: 'x' }) }]
        }
      }
      return { content: '查到了三条结果', toolCalls: [] }
    })
    const s = sink()
    const mgr = new AgentTaskManager(reg, model)
    const started = mgr.start({ prompt: '找一下' }, s)
    expect(started.ok).toBe(true)
    const final = await waitFinal(s.events)
    expect(final.type).toBe('final')
    expect(final.type === 'final' && final.answer).toContain('三条')
    const steps = s.events.filter((e) => e.type === 'step' && e.step.status === 'ok')
    expect(steps.length).toBe(3)
    expect(s.events.some((e) => e.type === 'state' && e.state === 'done')).toBe(true)
  })

  it('工具失败作为观察结果回传，模型可重试成功', async () => {
    let n = 0
    const reg = new ToolRegistry([readSpec('notes.search')], {
      'notes.search': async () => {
        n += 1
        if (n === 1) throw new Error('db busy')
        return { ok: true }
      }
    })
    let turn = 0
    const model = vi.fn(async (messages: AIChatMessage[]): Promise<AgentModelReply> => {
      turn += 1
      if (turn === 1) {
        return {
          content: '',
          toolCalls: [{ id: 'a', name: 'notes.search', arguments: '{"q":"x"}' }]
        }
      }
      if (turn === 2) {
        expect(messages.some((m) => m.role === 'tool' && m.content.includes('db busy'))).toBe(true)
        return {
          content: '',
          toolCalls: [{ id: 'b', name: 'notes.search', arguments: '{"q":"x"}' }]
        }
      }
      return { content: '重试后成功', toolCalls: [] }
    })
    const s = sink()
    const mgr = new AgentTaskManager(reg, model)
    mgr.start({ prompt: '重试' }, s)
    const final = await waitFinal(s.events)
    expect(final.type).toBe('final')
    expect(s.events.some((e) => e.type === 'step' && e.step.status === 'error')).toBe(true)
    expect(s.events.filter((e) => e.type === 'step' && e.step.status === 'ok').length).toBe(1)
  })

  it('写工具必须先审批：拒绝即终止，允许一次才执行', async () => {
    const writeSpec: AIToolSpec = {
      name: 'files.delete',
      title: '删除文件',
      description: '删除',
      inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
      risk: 'destructive',
      source: 'builtin'
    }
    const fn = vi.fn(async () => ({ deleted: true }))
    const reg = new ToolRegistry([writeSpec], { 'files.delete': fn })
    const model = vi.fn(async (): Promise<AgentModelReply> => ({
      content: '',
      toolCalls: [{ id: 'd1', name: 'files.delete', arguments: '{"path":"C:/a.txt"}' }]
    }))
    const s = sink()
    const mgr = new AgentTaskManager(reg, model)
    const { taskId } = mgr.start({ prompt: '删个文件' }, s)
    await new Promise((r) => setTimeout(r, 20))
    const approval = s.events.find((e) => e.type === 'approval')
    expect(approval).toBeTruthy()
    expect(fn).not.toHaveBeenCalled()
    expect(mgr.approve(taskId!, (approval as { callId: string }).callId, 'deny')).toBe(true)
    const final = await waitFinal(s.events)
    expect(final.type).toBe('error')
    expect(fn).not.toHaveBeenCalled()
    expect(mgr.list()).not.toContain(taskId)
  })

  it('用户停止后 1 秒内进入 cancelled，不再继续工具', async () => {
    const reg = new ToolRegistry([readSpec('notes.search')], {
      'notes.search': async () => ({ ok: true })
    })
    const model = vi.fn(
      (_m: AIChatMessage[], _t: AIToolSpec[], signal: AbortSignal) =>
        new Promise<AgentModelReply>((resolve) => {
          signal.addEventListener('abort', () => resolve({ content: '', toolCalls: [] }), {
            once: true
          })
        })
    )
    const s = sink()
    const mgr = new AgentTaskManager(reg, model)
    const { taskId } = mgr.start({ prompt: '慢任务' }, s)
    expect(taskId).toBeTruthy()
    await new Promise((r) => setTimeout(r, 20))
    const t0 = Date.now()
    expect(mgr.stop(taskId!)).toBe(true)
    const cancelled = await new Promise<boolean>((resolve) => {
      const timer = setInterval(() => {
        if (s.events.some((e) => e.type === 'state' && e.state === 'cancelled')) {
          clearInterval(timer)
          resolve(true)
        } else if (Date.now() - t0 > 1000) {
          clearInterval(timer)
          resolve(false)
        }
      }, 5)
    })
    expect(cancelled).toBe(true)
  })

  it('模型不支持 tools 时降级为普通回答', async () => {
    const reg = new ToolRegistry([readSpec('notes.search')], { 'notes.search': async () => ({}) })
    const model = vi.fn(async (_m: AIChatMessage[], tools: AIToolSpec[]) => ({
      content: tools.length === 0 ? '普通回答' : '不该出现',
      toolCalls: []
    }))
    const s = sink()
    const mgr = new AgentTaskManager(reg, model, () => false)
    mgr.start({ prompt: '你好' }, s)
    const final = await waitFinal(s.events)
    expect(s.events.some((e) => e.type === 'degraded')).toBe(true)
    expect(final.type === 'final' && final.answer).toBe('普通回答')
    expect(model.mock.calls[0]?.[1]).toEqual([])
  })

  it('循环不会无限：超过步数上限安全终止', async () => {
    const reg = new ToolRegistry([readSpec('notes.search')], {
      'notes.search': async () => ({ ok: true })
    })
    let i = 0
    const model = vi.fn(async (): Promise<AgentModelReply> => {
      i += 1
      return {
        content: '',
        toolCalls: [{ id: `c${i}`, name: 'notes.search', arguments: '{"q":"x"}' }]
      }
    })
    const s = sink()
    const mgr = new AgentTaskManager(reg, model)
    mgr.start({ prompt: '死循环', maxSteps: 2 }, s)
    const final = await waitFinal(s.events, 2000)
    expect(final.type).toBe('error')
    expect(final.type === 'error' && final.error).toContain('上限')
    expect(s.events.filter((e) => e.type === 'step').length).toBeLessThanOrEqual(4)
  })

  it('等待审批时用户停止：进入 cancelled，而不是误报「用户拒绝」', async () => {
    const writeSpec: AIToolSpec = {
      name: 'files.delete',
      title: '删除文件',
      description: '删除',
      inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
      risk: 'destructive',
      source: 'builtin'
    }
    const fn = vi.fn(async () => ({ deleted: true }))
    const reg = new ToolRegistry([writeSpec], { 'files.delete': fn })
    const model = vi.fn(async (): Promise<AgentModelReply> => ({
      content: '',
      toolCalls: [{ id: 'w1', name: 'files.delete', arguments: '{"path":"C:/a.txt"}' }]
    }))
    const s = sink()
    const mgr = new AgentTaskManager(reg, model)
    const { taskId } = mgr.start({ prompt: '删个文件' }, s)
    await waitFor(s.events, (e) => e.type === 'approval')
    expect(mgr.stop(taskId!)).toBe(true)
    await waitFor(s.events, (e) => e.type === 'state' && e.state === 'cancelled')
    expect(s.events.some((e) => e.type === 'error')).toBe(false)
    expect(s.events.some((e) => e.type === 'step' && e.step.status === 'denied')).toBe(false)
    expect(fn).not.toHaveBeenCalled()
  })

  it('降级判定不放宽：401 文案带 function 不降级，明确不支持 tools 才降级', async () => {
    const reg = new ToolRegistry([readSpec('notes.search')], { 'notes.search': async () => ({}) })

    const s1 = sink()
    const authErr = vi.fn(async (): Promise<AgentModelReply> => {
      throw new Error('AI API 401: function calling requires valid api key')
    })
    const mgr1 = new AgentTaskManager(reg, authErr)
    mgr1.start({ prompt: '你好' }, s1)
    const failed = await waitFor(s1.events, (e) => e.type === 'error')
    expect(failed.type === 'error' && failed.error).toContain('401')
    expect(s1.events.some((e) => e.type === 'degraded')).toBe(false)
    expect(authErr).toHaveBeenCalledTimes(1)

    const s2 = sink()
    const unsupported = vi.fn(
      async (_m: AIChatMessage[], tools: AIToolSpec[]): Promise<AgentModelReply> => {
        if (tools.length > 0) throw new Error('AI API 400: tools is not supported by this model')
        return { content: '普通回答', toolCalls: [] }
      }
    )
    const mgr2 = new AgentTaskManager(reg, unsupported)
    mgr2.start({ prompt: '你好' }, s2)
    const final = await waitFinal(s2.events)
    expect(s2.events.some((e) => e.type === 'degraded')).toBe(true)
    expect(final.type === 'final' && final.answer).toBe('普通回答')
  })

  it('一次回复的多个 tool call 超出步数上限：多出来的不执行，也不弹审批', async () => {
    const fn = vi.fn(async () => ({ ok: true }))
    const reg = new ToolRegistry([readSpec('notes.search')], { 'notes.search': fn })
    const model = vi.fn(async (): Promise<AgentModelReply> => ({
      content: '',
      toolCalls: [
        { id: 'a1', name: 'notes.search', arguments: '{"q":"x"}' },
        { id: 'a2', name: 'notes.search', arguments: '{"q":"y"}' }
      ]
    }))
    const s = sink()
    const mgr = new AgentTaskManager(reg, model)
    mgr.start({ prompt: '搜两次', maxSteps: 1 }, s)
    const err = await waitFor(s.events, (e) => e.type === 'error')
    expect(err.type === 'error' && err.error).toContain('上限')
    expect(fn).toHaveBeenCalledTimes(1)
    expect(s.events.filter((e) => e.type === 'step' && e.step.status === 'ok')).toHaveLength(1)
  })

  it('模型返回空 id 的 tool call：tool 结果消息的 tool_call_id 不为空', async () => {
    const reg = new ToolRegistry([readSpec('notes.search')], {
      'notes.search': async () => ({ ok: true })
    })
    let seenToolId = ''
    const model = vi.fn(async (messages: AIChatMessage[]): Promise<AgentModelReply> => {
      const toolMsg = messages.find((m) => m.role === 'tool')
      if (toolMsg) {
        seenToolId = toolMsg.tool_call_id ?? ''
        return { content: '完成', toolCalls: [] }
      }
      return { content: '', toolCalls: [{ id: '', name: 'notes.search', arguments: '{"q":"x"}' }] }
    })
    const s = sink()
    const mgr = new AgentTaskManager(reg, model)
    mgr.start({ prompt: '搜一下' }, s)
    const final = await waitFinal(s.events)
    expect(final.type).toBe('final')
    expect(seenToolId).not.toBe('')
  })
})
