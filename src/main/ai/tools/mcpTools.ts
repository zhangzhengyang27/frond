/**
 * Frond · MCP 工具 → Agent 工具（WP5-02）
 *
 * 只把**已经连上**的服务器工具交给模型：没连上的服务器没有活会话，
 * 列出来只会让模型调用一个必然失败的函数。
 *
 * 风险口径（默认从严）：
 * - destructiveHint=true → destructive，永远走审批，配置写 allow 也不能绕过
 * - readOnlyHint=true    → read，默认自动执行
 * - 无标注                → write，默认需要审批
 * - 配置 toolPolicy 单列 allow/ask/disable 可覆盖默认；ask 对只读工具也强制审批
 */
import type { AIToolSpec } from '../../../shared/aiTools'
import type { McpServerConfig, McpToolPolicy, McpServerView } from '../../../shared/wire/mcp'
import { serverViews } from '../../services/mcp/client'
import { readMcpServers } from '../../services/mcp/store'
import { callToolOnServer } from '../../services/mcp/client'
import type { Executor } from './registry'
import { metricsService } from '../../services/MetricsService'

export interface McpToolBinding {
  specs: AIToolSpec[]
  executors: Record<string, Executor>
  /** 供设置页/日志展示：哪些工具因策略被禁用 */
  disabled: Array<{ serverId: string; tool: string; reason: string }>
}

export function toolPolicyFor(
  cfg: McpServerConfig,
  tool: { name: string; annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean } }
): Exclude<McpToolPolicy, 'disable'> {
  const explicit = cfg.toolPolicy?.tools?.[tool.name]
  if (explicit === 'allow' || explicit === 'ask') return explicit
  if (explicit === 'disable') return 'ask' // 由 build 阶段跳过，这里给保守值
  if (cfg.toolPolicy?.default === 'allow' || cfg.toolPolicy?.default === 'ask') {
    return cfg.toolPolicy.default
  }
  return tool.annotations?.readOnlyHint === true && tool.annotations?.destructiveHint !== true
    ? 'allow'
    : 'ask'
}

export function buildMcpToolBindings(
  configs: McpServerConfig[] = readMcpServers(),
  views: McpServerView[] = serverViews(configs)
): McpToolBinding {
  const byId = new Map(configs.map((c) => [c.id, c]))
  const specs: AIToolSpec[] = []
  const executors: Record<string, Executor> = {}
  const disabled: McpToolBinding['disabled'] = []
  const usedNames = new Set<string>()

  for (const view of views) {
    const cfg = byId.get(view.id)
    if (!cfg || !cfg.enabled || view.status !== 'ready') continue
    for (const tool of view.tools) {
      const name = `mcp.${view.id}.${tool.name}`
      if (usedNames.has(name)) continue
      const policy = cfg.toolPolicy?.tools?.[tool.name] ?? cfg.toolPolicy?.default
      if (policy === 'disable') {
        disabled.push({ serverId: view.id, tool: tool.name, reason: '配置为禁用' })
        continue
      }
      const effective = toolPolicyFor(cfg, tool)
      const destructive = tool.annotations?.destructiveHint === true
      const readOnly = tool.annotations?.readOnlyHint === true && !destructive
      const risk: AIToolSpec['risk'] = destructive ? 'destructive' : readOnly ? 'read' : 'write'
      // 只读工具被显式 ask 时，用 write 让审批环接管；写类工具被显式 allow 时标记
      // autoApprove，但 destructive 永不放行——这一条不能由配置覆盖。
      const autoApprove = effective === 'allow' && !destructive
      usedNames.add(name)
      specs.push({
        name,
        title: `${view.label} · ${tool.name}`,
        description: tool.description || `${view.label} 提供的 MCP 工具 ${tool.name}`,
        inputSchema: tool.inputSchema,
        risk: effective === 'ask' && readOnly ? 'write' : risk,
        source: 'mcp',
        autoApprove,
        serverId: view.id,
        serverLabel: view.label,
        target: cfg.transport === 'http' ? 'remote' : 'local'
      })
      executors[name] = async (args) => {
        const res = await callToolOnServer(view.id, tool.name, args)
        metricsService.record('mcp_tool_called', {
          server: view.id,
          tool: tool.name,
          ok: res.ok
        })
        if (!res.ok) throw new Error(res.error || 'MCP 工具调用失败')
        return {
          server: view.label,
          tool: tool.name,
          text: res.text,
          ...(res.ignoredContent > 0 ? { ignoredContent: res.ignoredContent } : {})
        }
      }
    }
  }
  return { specs, executors, disabled }
}

/** 把当前 MCP 状态同步进注册表；返回本次暴露/禁用的数量，便于日志与设置页提示 */
export function syncMcpTools(registry: {
  replaceSource: (
    source: AIToolSpec['source'],
    specs: AIToolSpec[],
    executors: Record<string, Executor>
  ) => void
}): { exposed: number; disabled: number } {
  const built = buildMcpToolBindings()
  registry.replaceSource('mcp', built.specs, built.executors)
  return { exposed: built.specs.length, disabled: built.disabled.length }
}
