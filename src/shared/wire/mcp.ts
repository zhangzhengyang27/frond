/**
 * MCP 线格式类型（N6）。
 */

export interface McpServerConfig {
  id: string
  label: string
  command: string
  args: string[]
  /** 只在本机持有；读接口一律不回传值，只回键名（可能装着 token） */
  env: Record<string, string>
  enabled: boolean
}

export interface McpTool {
  name: string
  description: string
  /** 原样保留：界面只展示「要哪些参数」，不替服务器猜默认值 */
  inputSchema: Record<string, unknown>
}

export type McpStatus = 'stopped' | 'connecting' | 'ready' | 'error'

export interface McpServerView {
  id: string
  label: string
  status: McpStatus
  serverName?: string | undefined
  protocolVersion?: string | undefined
  tools: McpTool[]
  /** 被剔除的非法工具数（界面要如实说「N 个已忽略」） */
  skipped: number
  error?: string | undefined
}

export type McpCallResult = {
  ok: boolean
  text: string
  ignoredContent: number
  error?: string | undefined
}

export type McpServerPublic = Omit<McpServerConfig, 'env'> & { envKeys: string[] }

export interface McpToolSummary {
  name: string
  description: string
  required: string[]
}

export interface McpOverview {
  servers: Array<
    McpServerPublic & {
      status: McpStatus
      tools: McpToolSummary[]
      skipped: number
      error?: string | undefined
      serverName?: string | undefined
    }
  >
  rejected: Array<{ index: number; reason: string }>
}
