/**
 * WP5-02 · MCP 工具进入 Agent：annotations → 风险、toolPolicy → allow/ask/disable、
 * destructive 不可被配置绕过、断开服务器的工具不暴露。
 */
import { describe, expect, it, vi } from 'vitest'
import { buildMcpToolBindings, toolPolicyFor } from '../mcpTools'
import type { McpServerConfig, McpServerView } from '../../../../shared/wire/mcp'
import { ToolRegistry } from '../registry'
import type { AIToolCall } from '../../../../shared/aiTools'

const cfg = (over: Partial<McpServerConfig> = {}): McpServerConfig => ({
  id: 'srv',
  label: '测试服务器',
  command: 'node',
  args: [],
  env: {},
  enabled: true,
  ...over
})

const view = (over: Partial<McpServerView> = {}): McpServerView => ({
  id: 'srv',
  label: '测试服务器',
  status: 'ready',
  tools: [],
  skipped: 0,
  ...over
})

const tool = (
  name: string,
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean }
) => ({
  name,
  description: name,
  inputSchema: { type: 'object' },
  ...(annotations ? { annotations } : {})
})

describe('MCP toolPolicy', () => {
  it('未配置时：只读 allow、无标注 ask、destructive ask', () => {
    const c = cfg()
    expect(toolPolicyFor(c, tool('r', { readOnlyHint: true }))).toBe('allow')
    expect(toolPolicyFor(c, tool('u'))).toBe('ask')
    expect(toolPolicyFor(c, tool('d', { destructiveHint: true }))).toBe('ask')
  })

  it('default 与单工具覆盖优先于 annotations', () => {
    const c = cfg({ toolPolicy: { default: 'ask', tools: { read_a: 'allow', write_b: 'allow' } } })
    expect(toolPolicyFor(c, tool('read_a', { readOnlyHint: true }))).toBe('allow')
    expect(toolPolicyFor(c, tool('other', { readOnlyHint: true }))).toBe('ask')
    expect(toolPolicyFor(c, tool('write_b'))).toBe('allow')
  })
})

describe('buildMcpToolBindings', () => {
  it('只暴露 ready+enabled 的服务器；annotations 映射风险', () => {
    const b = buildMcpToolBindings(
      [cfg(), cfg({ id: 'off', enabled: false }), cfg({ id: 'down' })],
      [
        view({
          tools: [
            tool('read_a', { readOnlyHint: true }),
            tool('write_b'),
            tool('delete_c', { destructiveHint: true })
          ]
        }),
        view({ id: 'off', tools: [tool('x')] }),
        view({ id: 'down', status: 'stopped', tools: [tool('y')] })
      ]
    )
    const byName = new Map(b.specs.map((s) => [s.name, s]))
    expect([...byName.keys()].sort()).toEqual([
      'mcp.srv.delete_c',
      'mcp.srv.read_a',
      'mcp.srv.write_b'
    ])
    expect(byName.get('mcp.srv.read_a')!.risk).toBe('read')
    expect(byName.get('mcp.srv.read_a')!.autoApprove).toBe(true)
    expect(byName.get('mcp.srv.write_b')!.risk).toBe('write')
    expect(byName.get('mcp.srv.write_b')!.autoApprove).toBe(false)
    expect(byName.get('mcp.srv.delete_c')!.risk).toBe('destructive')
    expect(byName.get('mcp.srv.delete_c')!.autoApprove).toBe(false)
    expect(byName.get('mcp.srv.read_a')!.target).toBe('local')
  })

  it('disable 的工具不出现；ask 的只读工具强制走审批（risk=write）', () => {
    const b = buildMcpToolBindings(
      [cfg({ toolPolicy: { tools: { read_a: 'ask', hidden: 'disable' } } })],
      [view({ tools: [tool('read_a', { readOnlyHint: true }), tool('hidden')] })]
    )
    expect(b.specs).toHaveLength(1)
    expect(b.specs[0]!.name).toBe('mcp.srv.read_a')
    expect(b.specs[0]!.risk).toBe('write')
    expect(b.disabled).toEqual([{ serverId: 'srv', tool: 'hidden', reason: '配置为禁用' }])
  })

  it('destructive 即使配置 allow 也不能跳过审批', () => {
    const b = buildMcpToolBindings(
      [cfg({ toolPolicy: { tools: { danger: 'allow' } } })],
      [view({ tools: [tool('danger', { destructiveHint: true })] })]
    )
    expect(b.specs[0]!.risk).toBe('destructive')
    expect(b.specs[0]!.autoApprove).toBe(false)
  })

  it('显式 allow 的写工具 autoApprove；HTTP 目标标记 remote', () => {
    const b = buildMcpToolBindings(
      [
        cfg({ transport: 'http', url: 'https://example.com/mcp', toolPolicy: { default: 'allow' } })
      ],
      [view({ tools: [tool('write_b')] })]
    )
    expect(b.specs[0]!.autoApprove).toBe(true)
    expect(b.specs[0]!.target).toBe('remote')
  })

  it('注册表里 autoApprove 的写工具不触发审批；未标记的仍触发', async () => {
    const b = buildMcpToolBindings(
      [cfg({ toolPolicy: { tools: { write_auto: 'allow' } } })],
      [view({ tools: [tool('write_auto'), tool('write_ask')] })]
    )
    const registry = new ToolRegistry(b.specs, {
      ...b.executors,
      // 不真的打 MCP：替换执行器为回声
      'mcp.srv.write_auto': async (args) => ({ echoed: args }),
      'mcp.srv.write_ask': async (args) => ({ echoed: args })
    })
    const approve = vi.fn(async () => true)
    const call = (name: string): AIToolCall => ({ id: '1', name, arguments: '{}' })
    const auto = await registry.execute(call('mcp_srv_write_auto'), { taskId: 't', approve })
    expect(auto.ok).toBe(true)
    expect(approve).not.toHaveBeenCalled()
    const ask = await registry.execute(call('mcp_srv_write_ask'), { taskId: 't', approve })
    expect(ask.ok).toBe(true)
    expect(approve).toHaveBeenCalledTimes(1)
  })
})
