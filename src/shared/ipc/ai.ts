/**
 * IPC 契约 · AI 助手（2026-12-02 自 ipc-contract.ts 拆出，C3-6）
 */
import type {
  AIChatMessage,
  AIChatSession,
  AIConfig,
  AIModelPreset,
  AppEntry,
  ArchiveInfo,
  AutomationTaskView,
  DigestRunSummary,
  BrowserTab,
  DictionaryDefinition,
  FileSearchOptions,
  FrontmostContext,
  McpCallResult,
  McpOverview,
  McpServerPublic,
  McpServerView,
  McpToolCommand,
  MenuBarItem,
  PermissionId,
  PermissionState,
  PermissionStatus,
  ProcessInfo,
  TrashItem,
  WindowInfo
} from './contract-types'
import type { AIRunActionRequest, AIRunActionResult } from '../aiActions'
import type { ExtractedContext, ExtractContextRequest } from '../aiContext'
import type {
  AIAgentApprovalDecision,
  AIAgentRunRequest,
  AIAgentTrace
} from '../aiAgent'
import type { MetricEvent, MetricProps, MetricRow } from '../metrics'

export interface AiIpc {
  // ─────────── AI 助手（ai:*）───────────
  // 类型全在 src/shared/ai.ts（本来就是两端共用），不引 AIService.ts：
  // 后者 import electron + db/repos，会把主进程依赖拖进 web 编译程序。
  'ai:getConfig': { req: void; res: AIConfig }
  'ai:setConfig': { req: { patch: Partial<AIConfig> }; res: AIConfig }
  'ai:isConfigured': { req: void; res: boolean }
  // 前台上下文（P-4⑤ 第一层）：只读应用名+窗口标题；开关在 AI 页，默认关闭
  'ai:frontmostContext': { req: void; res: FrontmostContext }
  /** AI Quick Actions：按动作 + 上下文执行一次非流式请求（Sprint 1） */
  'ai:runAction': { req: AIRunActionRequest; res: AIRunActionResult }
  /** WP3-01：把文件/URL/图片读成正文（主进程负责体积、超时、SSRF） */
  'ai:extractContext': { req: ExtractContextRequest; res: ExtractedContext }
  /** 停止指定会话的流式生成（用户点“停止”时调用） */
  'ai:stop': { req: { sessionId: string }; res: boolean }
  /** BYOM：拉当前端点的模型列表（P-4①），顺带回连接的是哪个地址 */
  'ai:listModels': {
    req: void
    res: { ok: boolean; models: string[]; error?: string; url?: string }
  }
  // ── MCP 客户端最小面（P-4②）：连接只认已存配置的 id ──
  'mcp:overview': { req: void; res: McpOverview }
  'mcp:setServers': {
    req: { servers: unknown }
    res: {
      servers: McpServerPublic[]
      rejected: Array<{ index: number; reason: string }>
    }
  }
  'mcp:connect': { req: { id: string }; res: McpServerView }
  'mcp:stop': { req: { id: string }; res: boolean }
  'mcp:callTool': {
    req: { id: string; tool: string; args: Record<string, unknown> }
    res: { ok: boolean; text: string; ignoredContent: number; error?: string | undefined }
  }
  /** 工具清单缓存 → 根搜索命令行（P-4② 收尾）：不 spawn，纯读缓存 */
  'mcp:toolCommands': { req: void; res: McpToolCommand[] }
  /** 从搜索框跑一个工具：认 id + 工具名，参数是**字符串**（类型由主进程按 schema 定） */
  'mcp:runTool': {
    req: { id: string; tool: string; args: Record<string, string> }
    res: McpCallResult
  }
  // ── Automations（P-4④）：定时跑主进程可无界面执行的动作 ──
  'automation:list': { req: void; res: AutomationTaskView[] }
  'automation:save': {
    req: { tasks: unknown }
    res: {
      tasks: AutomationTaskView[]
      rejected: Array<{ index: number; reason: string }>
    }
  }
  'automation:runNow': {
    req: { id: string }
    res: { ok: boolean; error?: string | undefined; digest?: DigestRunSummary }
  }
  'automation:lastDigest': { req: void; res: DigestRunSummary | null }
  'automation:setEnabled': { req: { id: string; enabled: boolean }; res: AutomationTaskView[] }
  'ai:listSessions': { req: void; res: AIChatSession[] }
  'ai:getSession': { req: { id: string }; res: AIChatSession | null }
  'ai:saveSession': { req: AIChatSession; res: AIChatSession }
  'ai:deleteSession': { req: { id: string }; res: boolean }
  'ai:clearSessions': { req: void; res: boolean }
  'ai:listPresets': { req: void; res: AIModelPreset[] }
  'ai:savePreset': { req: { preset: AIModelPreset }; res: AIModelPreset[] }
  'ai:deletePreset': { req: { id: string }; res: AIModelPreset[] }
  'ai:applyPreset': { req: { id: string }; res: AIConfig | null }
  'ai:chat': {
    req: { sessionId: string; messages: AIChatMessage[] }
    res: { ok: boolean; text?: string; error?: string }
  }
  // ── WP4：Agent 任务模式（ai:agent:*）──
  'ai:agent:run': { req: AIAgentRunRequest; res: { ok: boolean; taskId?: string; error?: string } }
  'ai:agent:stop': { req: { taskId: string }; res: boolean }
  'ai:agent:approve': {
    req: { taskId: string; callId: string; decision: AIAgentApprovalDecision }
    res: boolean
  }
  'ai:agent:traceList': { req: void; res: AIAgentTrace[] }
  'ai:agent:traceGet': { req: { id: string }; res: AIAgentTrace | null }
  'ai:agent:traceDelete': { req: { id: string }; res: boolean }

  // ─────────── 迁移 / 备份 / 同步（migration:* / cloudBackup:* / syncdata:*）───────────
  'migration:listArchives': { req: void; res: ArchiveInfo[] }
  'migration:deleteArchive': { req: { archivePath: string }; res: { ok: boolean; error?: string } }
  'migration:restoreArchive': {
    req: { archivePath: string }
    res: { ok: boolean; restored: string[]; errors: string[] }
  }
  'migration:exportDb': { req: void; res: string | null }
  'migration:importDb': { req: void; res: { imported: boolean; filePath: string | null } }
  'migration:factoryReset': { req: void; res: boolean }
  'cloudBackup:list': {
    req: void
    res: {
      ok: boolean
      items?: Array<{ file: string; createdAt: number; size: number }>
      configured?: boolean
      error?: string
    }
  }
  'cloudBackup:backup': {
    req: { password: string }
    res: { ok: boolean; file?: string; error?: string }
  }
  'cloudBackup:restore': {
    req: { password: string; fileName?: string }
    res: { ok: boolean; error?: string }
  }
  'syncdata:status': {
    req: void
    res: { lastAppliedAt: number; snapshots: number; configured: boolean }
  }
  'syncdata:push': {
    req: void
    res: { ok: boolean; decision?: 'pull' | 'push' | 'noop' | undefined; error?: string }
  }
  'syncdata:pull': {
    req: void
    res: {
      ok: boolean
      decision?: 'pull' | 'push' | 'noop' | undefined
      applied?: number | undefined
      snapshot?: string | undefined
      conflicts?: number | undefined
      error?: string | undefined
    }
  }

  // ─────────── 日历（calendar:*，返回形状全部从 CalendarService 派生）───────────
  'calendar:status': {
    req: void
    res: {
      auth: {
        auth: 'authorized' | 'denied' | 'notDetermined' | 'unsupported'
        next: {
          title: string
          startMs: number
          endMs: number
          isAllDay: boolean
          meeting: {
            url: string
            provider:
              | 'zoom'
              | 'teams'
              | 'meet'
              | 'webex'
              | 'facetime'
              | 'whereby'
              | 'jitsi'
              | 'skype'
              | 'generic'
          } | null
          id?: string | undefined
        } | null
      }['auth']
    }
  }
  'calendar:requestAccess': {
    req: void
    res: { fired: boolean }
  }
  'calendar:next': {
    req: void
    res: {
      auth: 'authorized' | 'denied' | 'notDetermined' | 'unsupported'
      next: {
        title: string
        startMs: number
        endMs: number
        isAllDay: boolean
        meeting: {
          url: string
          provider:
            | 'zoom'
            | 'teams'
            | 'meet'
            | 'webex'
            | 'facetime'
            | 'whereby'
            | 'jitsi'
            | 'skype'
            | 'generic'
        } | null
        id?: string | undefined
      } | null
    }
  }
  'calendar:createEvent': {
    req: { title: string; startMs: number; endMs: number }
    res: { ok: boolean; error?: string }
  }
  'calendar:updateEvent': {
    req: { id: string; title: string; startMs: number; endMs: number }
    res: { ok: boolean; error?: string }
  }
  'calendar:deleteEvent': {
    req: { id: string }
    res: { ok: boolean; error?: string }
  }
  'calendar:schedule': {
    req: void
    res: {
      auth: 'authorized' | 'denied' | 'notDetermined' | 'unsupported'
      events: {
        title: string
        startMs: number
        endMs: number
        isAllDay: boolean
        meeting: {
          url: string
          provider:
            | 'zoom'
            | 'teams'
            | 'meet'
            | 'webex'
            | 'facetime'
            | 'whereby'
            | 'jitsi'
            | 'skype'
            | 'generic'
        } | null
        id?: string | undefined
      }[]
    }
  }

  // ─────────── 杂项小家族 ───────────
  'trash:list': { req: void; res: TrashItem[] }
  'trash:empty': { req: void; res: boolean }
  'trash:restore': { req: { itemPath: string }; res: boolean }
  'trash:delete': { req: { itemPath: string }; res: boolean }
  'trash:open': { req: void; res: boolean }

  'alias:getAll': { req: void; res: Record<string, string[]> }
  'alias:get': { req: { commandKey: string }; res: string[] }
  'alias:set': {
    req: { commandKey: string; alias: string }
    res: boolean
  }
  'alias:remove': {
    req: { commandKey: string; alias: string }
    res: boolean
  }

  'search:history:get': { req: void; res: string[] }
  'search:history:add': { req: { query: string }; res: string[] }
  'search:history:clear': { req: void; res: boolean }

  'get-applications': { req: void; res: AppEntry[] }
  'refresh-applications': { req: void; res: AppEntry[] }
  'launch-application': { req: { appPath: string }; res: { success: boolean; error?: string } }
  'create-new-window': { req: { route: string }; res: boolean }
  'app:isPrimaryWindow': { req: void; res: boolean }
  /** 隐藏主窗口（route-taken 让位 / 设置页 ESC 兜底；Raycast 式主窗退后台） */
  'app:hideMainWindow': { req: void; res: void }

  'find:files': {
    req: { query: string; limit?: number | undefined; opts?: FileSearchOptions | undefined }
    res: {
      ok: boolean
      supported: boolean
      items: Array<{
        path: string
        name: string
        dir: string
        size?: number | undefined
        modifiedAt?: number | undefined
      }>
      /** 'index' = #9 自建索引命中；其余为系统检索回退路径 */
      source?: 'index' | 'mdfind' | 'powershell'
      error?: string
    }
  }
  'find:reveal': { req: { filePath: string }; res: { ok: boolean; error?: string } }

  /** E2E-only：主进程通道调用计数快照（仅 FROND_E2E=1 时注册，见 src/main/e2eProbe.ts） */
  'e2e:probeCounts': { req: void; res: Record<string, number> }

  'systemcmd:run': { req: { id: string }; res: { ok: boolean; error?: string | undefined } }
  'systemcmd:ids': {
    req: void
    res: { system: string[]; window: string[] }
  }

  'browser:tabs:list': {
    req: void
    res: { ok: boolean; tabs: BrowserTab[]; supported: boolean }
  }
  'browser:tabs:activate': { req: { tab: BrowserTab }; res: { ok: boolean; error?: string } }

  'dictionary:open': { req: { word: string }; res: boolean }
  'dictionary:query': { req: { word: string }; res: DictionaryDefinition[] }

  'windows:list': { req: void; res: WindowInfo[] }
  'windows:activate': {
    req: {
      pid: number
      title: string
      /** B41-2：同 pid+title 的第 N 个窗口 */ occurrence?: number
    }
    res: boolean
  }

  // Kill Process（Raycast parity，2026-09-28；macOS，Windows 未验证由 handler 平台守卫）
  'process:list': { req: void; res: ProcessInfo[] }
  'process:kill': { req: { pid: number }; res: { success: boolean; error?: string } }

  // 菜单栏项搜索（Raycast「Search Menu Bar Items」parity；macOS，需辅助功能授权）
  'menubar:list': {
    req: void
    res: { ok: boolean; app: string | null; items: MenuBarItem[]; reason?: string }
  }
  'menubar:trigger': {
    req: { segments: string[]; title: string }
    res: { ok: boolean; error?: string }
  }

  // ── macOS 权限面板（P-3.5）：真状态 / 真申请 / 真跳转 ──
  'permissions:probe': { req: void; res: PermissionStatus[] }
  'permissions:request': {
    req: { id: PermissionId }
    res: { fired: boolean; state: PermissionState; note?: string | undefined }
  }
  'permissions:openSettings': {
    req: { id: PermissionId | 'privacy' }
    res: { ok: boolean; error?: string }
  }
  /** extension：录制引擎决定容器（mediarecorder=webm，webcodecs=mp4）；缺省 webm 兼容旧渲染端 */
  /** 分片写盘与一次性写盘共用同一返回形状（成功带 filePath/historyId，失败带 error） */

  'pomodoro:dispatchShortcut': {
    req: { action: 'toggle' | 'skip' | 'reset' }
    res: boolean
  }

  // ─────────── 本地使用指标（WP8-01，只存本机、不自动上传）───────────
  'metrics:record': { req: { event: MetricEvent; props?: MetricProps }; res: void }
  'metrics:list': { req: { limit?: number }; res: MetricRow[] }
  'metrics:stats': { req: void; res: Array<{ event: MetricEvent; count: number }> }
  'metrics:exportJson': { req: void; res: string }
  'metrics:clear': { req: void; res: number }
}
