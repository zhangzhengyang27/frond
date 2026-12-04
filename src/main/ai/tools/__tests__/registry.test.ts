import { describe, expect, it, vi } from 'vitest'
import {
  capToolResult,
  validateToolArguments,
  type AIToolSpec
} from '../../../../shared/aiTools'
import { ToolRegistry, builtinToolSpecs } from '../registry'
import type { AIToolCall, AIToolContext } from '../../../../shared/aiTools'

const schema = {
  type: 'object',
  properties: {
    query: { type: 'string', maxLength: 5 },
    limit: { type: 'integer', minimum: 1, maximum: 20 },
    mode: { type: 'string', enum: ['name', 'content'] }
  },
  required: ['query']
}

const ctx = (over: Partial<AIToolContext> = {}): AIToolContext => ({
  taskId: 't1',
  ...over
})

const call = (name: string, args: unknown): AIToolCall => ({
  id: 'c1',
  name,
  arguments: typeof args === 'string' ? args : JSON.stringify(args)
})

describe('WP4-01 工具参数校验', () => {
  it('必填缺失/类型不符报错', () => {
    expect(validateToolArguments(schema, {}).ok).toBe(false)
    expect(validateToolArguments(schema, { query: 1 }).ok).toBe(false)
  })

  it('多余字段丢弃，字符串按 maxLength 截断，数字按范围收敛', () => {
    const r = validateToolArguments(schema, { query: 'abcdefgh', limit: 99, extra: 1 })
    expect(r.ok).toBe(true)
    expect(r.value).toEqual({ query: 'abcde', limit: 20 })
    expect(r.dropped).toEqual(['extra'])
  })

  it('enum 之外的字符串被拒绝', () => {
    expect(validateToolArguments(schema, { query: 'a', mode: 'other' }).ok).toBe(false)
  })
})

describe('WP4-01 工具注册表', () => {
  it('内置工具 ≥6 个，只读工具仍有 8 个，写/删单独标风险', () => {
    const specs = builtinToolSpecs()
    expect(specs.length).toBeGreaterThanOrEqual(6)
    expect(specs.filter((s) => s.risk === 'read').length).toBeGreaterThanOrEqual(8)
    expect(specs.find((s) => s.name === 'files.write')?.risk).toBe('write')
    expect(specs.find((s) => s.name === 'files.delete')?.risk).toBe('destructive')
    expect(new Set(specs.map((s) => s.name)).size).toBe(specs.length)
  })

  it('未知工具被拒绝', async () => {
    const reg = new ToolRegistry(builtinToolSpecs(), {})
    const r = await reg.execute(call('shell.exec', { cmd: 'rm -rf /' }), ctx())
    expect(r.ok).toBe(false)
    expect(r.error).toBe('unknown-tool')
    expect(r.content).not.toContain('rm -rf')
  })

  it('非法 JSON 与非法参数被拒绝', async () => {
    const reg = new ToolRegistry(builtinToolSpecs(), { 'notes.get': async () => ({}) })
    expect((await reg.execute(call('notes.get', '{oops'), ctx())).error).toBe('bad-arguments')
    expect((await reg.execute(call('notes.get', {}), ctx())).error).toBe('bad-arguments')
  })

  it('只读工具自动执行，结果 JSON 化并带风险', async () => {
    const reg = new ToolRegistry(builtinToolSpecs(), {
      'focus.stats': async () => ({ today: { minutes: 25 } })
    })
    const r = await reg.execute(call('focus.stats', {}), ctx())
    expect(r.ok).toBe(true)
    expect(r.risk).toBe('read')
    expect(r.content).toContain('25')
  })

  it('写工具没有审批通道时拒绝，审批通过后才执行', async () => {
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
    const denied = await reg.execute(call('files.delete', { path: 'C:\\a.txt' }), ctx())
    expect(denied.denied).toBe(true)
    expect(fn).not.toHaveBeenCalled()

    const approve = vi.fn(async () => true)
    const allowed = await reg.execute(call('files.delete', { path: 'C:\\a.txt' }), ctx({ approve }))
    expect(approve).toHaveBeenCalledOnce()
    expect(allowed.ok).toBe(true)
    expect(fn).toHaveBeenCalledOnce()
  })

  it('destructive 即使标了 autoApprove 也强制审批', async () => {
    const spec: AIToolSpec = {
      name: 'files.delete',
      title: '删除文件',
      description: '删除',
      inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
      risk: 'destructive',
      source: 'builtin',
      autoApprove: true
    }
    const fn = vi.fn(async () => ({ deleted: true }))
    const approve = vi.fn(async () => false)
    const reg = new ToolRegistry([spec], { 'files.delete': fn })
    const denied = await reg.execute(call('files.delete', { path: 'C:\\a.txt' }), ctx({ approve }))
    expect(denied.denied).toBe(true)
    expect(approve).toHaveBeenCalledOnce()
    expect(fn).not.toHaveBeenCalled()
  })

  it('工具超时被归一化为错误，输出超长被截断', async () => {
    const reg = new ToolRegistry(
      [
        {
          name: 'slow',
          title: 'slow',
          description: 'slow',
          inputSchema: { type: 'object', properties: {} },
          risk: 'read',
          source: 'builtin'
        }
      ],
      { slow: () => new Promise(() => {}) },
      20
    )
    const r = await reg.execute(call('slow', {}), ctx())
    expect(r.ok).toBe(false)
    expect(r.error).toContain('超时')
    expect(capToolResult('x'.repeat(100), 50)).toContain('已截断')
  })

  it('OpenAI 函数名去点号后能还原注册名', () => {
    const reg = new ToolRegistry(builtinToolSpecs(), {})
    const api = reg.toOpenAITools()
    expect(api[0]).toMatchObject({ type: 'function' })
    expect(reg.resolveCallName('notes_search')).toBe('notes.search')
  })
})
