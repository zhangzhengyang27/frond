/**
 * Frond · preload AI API
 *
 * 从 index.ts 拆出：AI 通道数量已过百，单文件继续增长会踩 1000 行棘轮。
 * 这里只做 typedInvoke 绑定，不承载业务逻辑。
 */
import { ipcRenderer } from 'electron'
import type { IpcRequest } from '../shared/ipc-contract'
import type { AIStreamChunk } from '../shared/ai'
import type { AIAgentEvent, AIAgentRunRequest, AIAgentApprovalDecision } from '../shared/aiAgent'
import { typedInvoke } from './typedIpc'

export function createAiApi() {
  return {
    getConfig: () => typedInvoke('ai:getConfig'),
    setConfig: (patch: IpcRequest<'ai:setConfig'>['patch']) =>
      typedInvoke('ai:setConfig', { patch }),
    isConfigured: () => typedInvoke('ai:isConfigured'),
    /** 前台上下文（P-4⑤ 第一层）：只读应用名+窗口标题，开关在 AI 页 */
    getFrontmostContext: () => typedInvoke('ai:frontmostContext'),
    /** BYOM：探测当前端点并拉模型列表（P-4①） */
    listModels: () => typedInvoke('ai:listModels'),
    /** MCP 客户端最小面（P-4②）：连接只认已存配置的 id */
    mcpOverview: () => typedInvoke('mcp:overview'),
    mcpSetServers: (servers: unknown) => typedInvoke('mcp:setServers', { servers }),
    mcpConnect: (id: string) => typedInvoke('mcp:connect', { id }),
    mcpStop: (id: string) => typedInvoke('mcp:stop', { id }),
    mcpCallTool: (id: string, tool: string, args: Record<string, unknown>) =>
      typedInvoke('mcp:callTool', { id, tool, args }),
    /** 工具清单缓存 → 根搜索命令（P-4② 收尾）：纯读缓存，不 spawn */
    mcpToolCommands: () => typedInvoke('mcp:toolCommands'),
    /** 从搜索框跑一个工具（未连接时主进程先连接；参数以字符串送，类型主进程定） */
    mcpRunTool: (payload: { id: string; tool: string; args: Record<string, string> }) =>
      typedInvoke('mcp:runTool', payload),
    /** Automations（P-4④） */
    automationList: () => typedInvoke('automation:list'),
    automationSave: (tasks: unknown) => typedInvoke('automation:save', { tasks }),
    automationRunNow: (id: string) => typedInvoke('automation:runNow', { id }),
    automationLastDigest: () => typedInvoke('automation:lastDigest'),
    automationSetEnabled: (id: string, enabled: boolean) =>
      typedInvoke('automation:setEnabled', { id, enabled }),
    chat: (
      sessionId: IpcRequest<'ai:chat'>['sessionId'],
      messages: IpcRequest<'ai:chat'>['messages']
    ) => typedInvoke('ai:chat', { sessionId, messages }),
    /** AI Quick Actions：动作 + 上下文，非流式返回完整结果 */
    runAction: (actionId: string, context: IpcRequest<'ai:runAction'>['context']) =>
      typedInvoke('ai:runAction', { actionId, context }),
    /** WP3-01：提取文件/URL/图片正文（主进程负责 SSRF/体积/OCR） */
    extractContext: (context: IpcRequest<'ai:extractContext'>['context'], maxChars?: number) =>
      typedInvoke('ai:extractContext', { context, ...(maxChars ? { maxChars } : {}) }),
    /** 停止当前会话的流式生成 */
    stop: (sessionId: string) => typedInvoke('ai:stop', { sessionId }),
    onStreamChunk: (cb: (payload: { sessionId: string } & AIStreamChunk) => void): (() => void) => {
      const listener = (_e: Electron.IpcRendererEvent, payload: unknown): void =>
        cb(payload as { sessionId: string } & AIStreamChunk)
      ipcRenderer.on('ai:stream-chunk', listener)
      return () => ipcRenderer.removeListener('ai:stream-chunk', listener)
    },
    // 对话历史
    listSessions: () => typedInvoke('ai:listSessions'),
    getSession: (id: string) => typedInvoke('ai:getSession', { id }),
    saveSession: (session: IpcRequest<'ai:saveSession'>) => typedInvoke('ai:saveSession', session),
    deleteSession: (id: string) => typedInvoke('ai:deleteSession', { id }),
    clearSessions: () => typedInvoke('ai:clearSessions'),
    // 模型预设
    listPresets: () => typedInvoke('ai:listPresets'),
    savePreset: (preset: IpcRequest<'ai:savePreset'>['preset']) =>
      typedInvoke('ai:savePreset', { preset }),
    deletePreset: (id: string) => typedInvoke('ai:deletePreset', { id }),
    applyPreset: (id: string) => typedInvoke('ai:applyPreset', { id }),
    // WP4：Agent 任务模式
    agentRun: (request: AIAgentRunRequest) => typedInvoke('ai:agent:run', request),
    agentStop: (taskId: string) => typedInvoke('ai:agent:stop', { taskId }),
    agentApprove: (taskId: string, callId: string, decision: AIAgentApprovalDecision) =>
      typedInvoke('ai:agent:approve', { taskId, callId, decision }),
    agentTraceList: () => typedInvoke('ai:agent:traceList'),
    agentTraceGet: (id: string) => typedInvoke('ai:agent:traceGet', { id }),
    agentTraceDelete: (id: string) => typedInvoke('ai:agent:traceDelete', { id }),
    onAgentEvent: (cb: (payload: AIAgentEvent) => void): (() => void) => {
      const listener = (_e: Electron.IpcRendererEvent, payload: unknown): void =>
        cb(payload as AIAgentEvent)
      ipcRenderer.on('ai:agent:event', listener)
      return () => ipcRenderer.removeListener('ai:agent:event', listener)
    }
  }
}
