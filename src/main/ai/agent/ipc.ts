/**
 * Frond · Agent IPC（WP4-02/03）
 *
 * 与 AIService 分开注册，避免 AIService ↔ runner 互相 import。
 */
import { typedHandle } from '../../ipc/typedIpc'
import { getAIConfig, isAIConfigured, chatWithTools } from '../../services/AIService'
import { supportsTools } from '../../../shared/ai'
import { toolRegistry } from '../tools/registry'
import { syncMcpTools } from '../tools/mcpTools'
import { AgentTaskManager } from './runner'
import {
  deleteAgentTrace,
  getAgentTrace,
  listAgentTraces
} from './traceStore'

const manager = new AgentTaskManager(
  toolRegistry,
  (messages, tools, signal) => chatWithTools(getAIConfig(), messages, tools, signal),
  () => supportsTools(getAIConfig())
)

export function registerAgentIpc(): void {
  typedHandle('ai:agent:run', (event, req) => {
    if (!isAIConfigured()) return { ok: false, error: 'AI 未配置：请先在设置里启用并填写模型' }
    // 每次任务前按当前活会话重建 MCP 工具：设置页断开/换服务器后，模型不该还看到旧工具
    syncMcpTools(toolRegistry)
    const sink = {
      send: (channel: string, payload: unknown): void => {
        if (!event.sender.isDestroyed()) event.sender.send(channel, payload)
      },
      isDestroyed: (): boolean => event.sender.isDestroyed()
    }
    return manager.start(req, sink)
  })

  typedHandle('ai:agent:stop', (_e, req) => manager.stop(req.taskId))
  typedHandle('ai:agent:approve', (_e, req) =>
    manager.approve(req.taskId, req.callId, req.decision)
  )
  typedHandle('ai:agent:traceList', () => listAgentTraces())
  typedHandle('ai:agent:traceGet', (_e, req) => getAgentTrace(req.id))
  typedHandle('ai:agent:traceDelete', (_e, req) => deleteAgentTrace(req.id))
}
