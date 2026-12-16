/**
 * Frond · AI 服务（P0-3）
 *
 * OpenAI 兼容 API 调用层：
 * - 配置存储在 electron-store（apiKey 仅存本机）
 * - 支持流式响应（SSE），通过 WebContents 推送增量 chunk
 * - 非流式兜底（流式失败时回退到完整响应）
 *
 * 设计约束：
 * - 不内置任何 API Key，用户自行配置
 * - baseUrl 可自定义（DeepSeek / 通义 / Ollama 等 OpenAI 兼容端点）
 * - 请求超时 60s，避免挂起
 */
// node-fetch@2 的 RequestInit.signal 用自带 AbortSignal 形状，与 DOM 全局同名类型结构性失配
// （@types/node-fetch 未跟随 DOM 演进）；运行时即同一对象，cast 仅收口类型层。

import { type WebContents } from 'electron'
import { prefRepository } from '../db/repos'
import type {
  AIConfig,
  AIChatMessage,
  AIStreamChunk,
  AIChatSession,
  AIModelCapabilities,
  AIModelPreset
} from '../../shared/ai'
import {
  aiConfigUsable,
  aiModelsUrl,
  AI_MAX_CONTEXT_CHARS,
  DEEPSEEK_MAX_OUTPUT_TOKENS,
  DEFAULT_AI_CONFIG,
  DEFAULT_AI_SYSTEM_PROMPT,
  findProvider,
  isDeepSeekProvider,
  isLocalAiBaseUrl,
  LEGACY_AI_SYSTEM_PROMPT,
  modelsPathFor,
  parseModelList,
  providerIdFromBaseUrl,
  trimAIChatMessages
} from '../../shared/ai'
import {
  AI_ACTION_SYSTEM_SUFFIX,
  buildAIActionPrompt,
  type AIRunActionRequest,
  type AIRunActionResult
} from '../../shared/aiActions'
import { encryptText, decryptText } from '../utils/crypto'
import { assertAiEndpointAllowed } from '../utils/aiEndpointGuard'
import { typedHandle } from '../ipc/typedIpc'
import { extractContext } from '../ai/context/extract'
import { readFrontmostContext } from '../utils/screenAwareness'
// AI 通道带 Bearer 凭据，必须走 DNS 钉住（B40）：全局 undici fetch 会静默忽略
// agent 选项（守卫 check-then-fetch 之间的重绑定第二次解析不受拦），node-fetch
// v2 的 agent selector 才真正落到连接层 lookup 复判——与插件代理/市场同款
import fetch from 'node-fetch'
import { Readable } from 'node:stream'
import { pinningAgentSelector } from '../launcher/dnsPinning'
import { log } from './LogService'
import { metricsService } from './MetricsService'

const STORE_KEY = 'ai.config'
const SESSIONS_KEY = 'ai.sessions'
const MAX_SESSIONS = 50
const MAX_MESSAGES_PER_SESSION = 100
/** 流式空闲超时：每收到数据就重置，慢模型的长回答不会被硬切 */
const STREAM_IDLE_TIMEOUT_MS = 60_000
/** 流式总时长硬上限：防服务端无限慢速滴漏 */
const STREAM_MAX_TOTAL_MS = 10 * 60 * 1000

/**
 * 正在进行的流式请求：按 sessionId 保存 controller，供“停止生成”中止。
 * 同一 session 再次发送时先中止旧请求，避免两个流同时往同一个气泡追加。
 */
const activeStreams = new Map<string, AbortController>()

// 存储：SQLite pref_preferences（原 electron-store，双栈收尾第二批；
// 旧 config.json 的 ai.config / ai.sessions 由 dataMigrations.migrateAiFromLegacyStore 导入）
function readKv<T>(key: string, fallback: T): T {
  const raw = prefRepository.get(key)
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function writeKv(key: string, value: unknown): void {
  prefRepository.set(key, JSON.stringify(value))
}

/** 能力标记只收已知键与正数窗口，防止渲染端塞任意对象进配置 */
function sanitizeCapabilities(input: unknown): AIModelCapabilities | undefined {
  if (!input || typeof input !== 'object') return undefined
  const raw = input as Record<string, unknown>
  const out: AIModelCapabilities = {}
  for (const key of ['tools', 'vision', 'embedding'] as const) {
    if (typeof raw[key] === 'boolean') out[key] = raw[key]
  }
  const n = Math.trunc(Number(raw.contextWindow))
  if (Number.isFinite(n) && n > 0) out.contextWindow = n
  return Object.keys(out).length > 0 ? out : undefined
}

/** 读取配置（与默认值合并，缺字段自动补齐；API Key 解密） */
export function getAIConfig(): AIConfig {
  const saved = readKv<Partial<AIConfig>>(STORE_KEY, {})
  const merged = { ...DEFAULT_AI_CONFIG, ...saved }

  // provider 迁移：显式有效值优先；旧版本「一律写 deepseek」的按 baseUrl 纠正。
  // 不这么做，Ollama / OpenAI 的存量配置会被悄悄打到 DeepSeek 上。
  const savedProvider = findProvider(merged.provider)
  if (!savedProvider) {
    merged.provider = providerIdFromBaseUrl(merged.baseUrl) ?? 'deepseek'
  } else if (savedProvider.id === 'deepseek') {
    const inferred = providerIdFromBaseUrl(merged.baseUrl)
    if (inferred && inferred !== 'deepseek') merged.provider = inferred
  }
  const provider = findProvider(merged.provider) ?? findProvider('deepseek')!

  // baseUrl 迁移：空值补 provider 默认；provider 已不是 DeepSeek、地址却还停在
  // DeepSeek 默认的（旧版强制迁移留下的），纠正到 provider 自己的地址。
  const base = (merged.baseUrl ?? '').trim()
  if (!base) merged.baseUrl = provider.id === 'custom' ? '' : provider.baseUrl
  else if (
    provider.id !== 'deepseek' &&
    provider.baseUrl &&
    base === findProvider('deepseek')!.baseUrl
  ) {
    merged.baseUrl = provider.baseUrl
  }
  // 旧用户常把 Ollama / LM Studio 写成根地址；聊天端点必须带 /v1。
  if ((provider.id === 'ollama' || provider.id === 'lmstudio') && merged.baseUrl) {
    try {
      const url = new URL(merged.baseUrl)
      if (url.pathname === '/' || url.pathname === '') {
        url.pathname = '/v1'
        merged.baseUrl = url.toString().replace(/\/$/, '')
      }
    } catch {
      /* 非法 URL 留给端点守卫报错 */
    }
  }

  // 旧配置没有思考字段：默认关闭，保持 deepseek-chat 时代的非思考行为。
  if (merged.thinking !== 'enabled' && merged.thinking !== 'disabled') {
    merged.thinking = DEFAULT_AI_CONFIG.thinking
  }
  if (!['low', 'high', 'max'].includes(merged.reasoningEffort)) {
    merged.reasoningEffort = DEFAULT_AI_CONFIG.reasoningEffort
  }
  // max_tokens 只控制输出；上下文由模型固定，没有对应请求参数。
  const maxTokens = Math.trunc(Number(merged.maxTokens))
  merged.maxTokens =
    Number.isFinite(maxTokens) && maxTokens >= 1 && maxTokens <= DEEPSEEK_MAX_OUTPUT_TOKENS
      ? maxTokens
      : DEFAULT_AI_CONFIG.maxTokens
  const contextChars = Math.trunc(Number(merged.contextChars))
  merged.contextChars =
    Number.isFinite(contextChars) && contextChars >= 0
      ? Math.min(AI_MAX_CONTEXT_CHARS, contextChars)
      : DEFAULT_AI_CONFIG.contextChars
  // 旧模型名迁移：deepseek-chat 已停用；空模型回落到当前 provider 的默认。
  const model = (merged.model ?? '').trim()
  if (!model || model === 'deepseek-chat') {
    merged.model = provider.id === 'deepseek' ? DEFAULT_AI_CONFIG.model : provider.model
  } else if (provider.id !== 'deepseek' && /^deepseek/i.test(model)) {
    // 旧版强制迁移可能把 deepseek-flash 写进 OpenAI/Ollama 配置；不能拿它发请求。
    merged.model = provider.model
  }
  if (!merged.systemPrompt?.trim() || merged.systemPrompt === LEGACY_AI_SYSTEM_PROMPT) {
    merged.systemPrompt = DEFAULT_AI_SYSTEM_PROMPT
  }
  // 解密 API Key（向后兼容：明文旧数据 decryptText 原样返回）
  if (merged.apiKey) merged.apiKey = decryptText(merged.apiKey)
  // 解密预设中的 API Key
  if (merged.modelPresets && Array.isArray(merged.modelPresets)) {
    merged.modelPresets = merged.modelPresets.map((p) => {
      const capabilities = sanitizeCapabilities(p.capabilities)
      return {
        ...p,
        apiKey: p.apiKey ? decryptText(p.apiKey) : '',
        ...(capabilities ? { capabilities } : {})
      }
    })
  }
  merged.capabilities = sanitizeCapabilities(merged.capabilities) ?? {}
  return merged
}

/** 保存配置（增量合并；API Key 加密；baseUrl 变更时过端点守卫） */
export async function setAIConfig(patch: Partial<AIConfig>): Promise<AIConfig> {
  const current = getAIConfig()
  const effective: Partial<AIConfig> = { ...patch }
  let providerChanged = false

  if (effective.provider !== undefined) {
    const nextProvider = findProvider(effective.provider)
    if (!nextProvider) throw new Error('未知的 AI 服务方')
    // 只换服务方、没给地址/模型时，用该 provider 的默认值补齐；显式传了就不覆盖。
    if (effective.provider !== current.provider) {
      providerChanged = true
      if ((effective.baseUrl === undefined || effective.baseUrl === '') && nextProvider.baseUrl) {
        effective.baseUrl = nextProvider.baseUrl
      }
      if ((effective.model === undefined || effective.model === '') && nextProvider.model) {
        effective.model = nextProvider.model
      }
    }
  }
  if (effective.capabilities !== undefined) {
    effective.capabilities = sanitizeCapabilities(effective.capabilities) ?? {}
  }

  // baseUrl 是渲染端可写、主进程会携带 Authorization 请求的目标：
  // 只在地址真的变了时做入库前守卫。否则用户只改温度/上下文，也会因为
  // 当前网络把默认域名解析到 fake-ip 而保存失败；请求时仍会再校验。
  const nextBaseUrl = effective.baseUrl?.trim()
  if (nextBaseUrl && nextBaseUrl !== current.baseUrl) {
    const guard = await assertAiEndpointAllowed(nextBaseUrl)
    if (!guard.ok) throw new Error(guard.reason)
  }
  // B40 脱敏回写语义：空 apiKey = 保持已存（掩码表单留空的默认行为）。
  // 清除凭据走 enabled 开关（AI 关闭时 key 无害）；预设按 id 回填已存 Key。
  if (effective.apiKey === '') delete effective.apiKey
  if (effective.maxTokens !== undefined) {
    const n = Math.trunc(Number(effective.maxTokens))
    effective.maxTokens = Number.isFinite(n)
      ? Math.min(DEEPSEEK_MAX_OUTPUT_TOKENS, Math.max(1, n))
      : DEFAULT_AI_CONFIG.maxTokens
  }
  if (effective.contextChars !== undefined) {
    const n = Math.trunc(Number(effective.contextChars))
    effective.contextChars = Number.isFinite(n)
      ? Math.min(AI_MAX_CONTEXT_CHARS, Math.max(0, n))
      : DEFAULT_AI_CONFIG.contextChars
  }
  if (effective.thinking !== undefined && effective.thinking !== 'enabled') {
    effective.thinking = 'disabled'
  }
  if (
    effective.reasoningEffort !== undefined &&
    !['low', 'high', 'max'].includes(effective.reasoningEffort)
  ) {
    effective.reasoningEffort = DEFAULT_AI_CONFIG.reasoningEffort
  }
  if (effective.modelPresets) {
    const storedPresets = new Map(current.modelPresets.map((p) => [p.id, p]))
    effective.modelPresets = effective.modelPresets.map((p) => {
      if (p.apiKey !== '') return p
      return { ...p, apiKey: storedPresets.get(p.id)?.apiKey ?? '' }
    })
  }
  const next = { ...current, ...effective }
  // 加密 API Key（避免重复加密）
  if (next.apiKey && !next.apiKey.startsWith('enc:')) {
    next.apiKey = encryptText(next.apiKey)
  }
  // 加密预设中的 API Key
  if (next.modelPresets && Array.isArray(next.modelPresets)) {
    next.modelPresets = next.modelPresets.map((p) => ({
      ...p,
      apiKey: p.apiKey && !p.apiKey.startsWith('enc:') ? encryptText(p.apiKey) : p.apiKey
    }))
  }
  writeKv(STORE_KEY, next)
  if (providerChanged) {
    // 只记 provider id；地址与 key 不进指标（WP8-01）
    metricsService.record('provider_switched', {
      ...(next.provider ? { provider: next.provider } : {})
    })
  }
  // 返回解密后的配置给调用方
  return getAIConfig()
}

/**
 * 「已配置」的口径（P-4① BYOM）：**本地端点不要求 key**。
 * 旧口径把 apiKey 当必要条件，于是 Ollama / LM Studio 这类「跑在本机、没有 key」的
 * 配置永远显示未配置——用户只能为了过检查随手塞一串假 key。
 */
export function isAIConfigured(): boolean {
  const cfg = getAIConfig()
  return cfg.enabled && aiConfigUsable(cfg)
}

/**
 * 统一请求体。
 * `thinking` / `reasoning_effort` 是 DeepSeek 扩展：其他兼容端点（Ollama /
 * LM Studio / OpenAI）不认这些字段，只对 DeepSeek 发送，避免 400。
 */
function buildChatBody(
  cfg: AIConfig,
  messages: AIChatMessage[],
  stream: boolean
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: cfg.model,
    messages: trimAIChatMessages(messages, cfg.contextChars),
    temperature: cfg.temperature,
    max_tokens: cfg.maxTokens,
    stream
  }
  if (isDeepSeekProvider(cfg.provider)) {
    body.thinking = cfg.thinking === 'enabled' ? { type: 'enabled' } : { type: 'disabled' }
    if (cfg.thinking === 'enabled') body.reasoning_effort = cfg.reasoningEffort
  }
  return body
}

/** 有 Key 才带 Authorization；本地端点（Ollama / LM Studio）连空 Bearer 都不发 */
function authHeaders(cfg: AIConfig): Record<string, string> {
  const provider = findProvider(cfg.provider)
  if (provider && provider.keyRequired === false && provider.id !== 'custom') return {}
  const key = (cfg.apiKey ?? '').trim()
  return key ? { Authorization: `Bearer ${key}` } : {}
}

/**
 * 非流式聊天：完整响应一次性返回。
 * 用于不支持流式的场景或流式失败兜底。
 */
async function chatNonStream(cfg: AIConfig, messages: AIChatMessage[]): Promise<string> {
  const url = `${cfg.baseUrl.replace(/\/$/, '')}/chat/completions`
  const guard = await assertAiEndpointAllowed(cfg.baseUrl)
  if (!guard.ok) throw new Error(guard.reason)
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(cfg)
    },
    body: JSON.stringify(buildChatBody(cfg, messages, false)),
    signal: AbortSignal.timeout(60000) as never,
    agent: pinningAgentSelector()
  })
  if (!resp.ok) {
    const text = await resp.text().catch(() => '')
    throw new Error(`AI API ${resp.status}: ${text.slice(0, 200)}`)
  }
  const data = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  return data.choices?.[0]?.message?.content ?? ''
}

/**
 * 流式失败时携带「已向渲染端推送的字符数」：handler 据此决定能否回退非流式
 * （已推送过部分内容时回退会整段重发 → 渲染端前缀重复）。
 */
class AIStreamError extends Error {
  pushedChars: number
  stopped: boolean
  constructor(message: string, pushedChars: number, stopped = false) {
    super(message)
    this.name = 'AIStreamError'
    this.pushedChars = pushedChars
    this.stopped = stopped
  }
}

/**
 * 流式聊天：通过 SSE 解析增量，逐 chunk 推送给指定 WebContents。
 * 返回完整文本。
 */
async function chatStream(
  cfg: AIConfig,
  messages: AIChatMessage[],
  target: WebContents,
  sessionId: string
): Promise<string> {
  const url = `${cfg.baseUrl.replace(/\/$/, '')}/chat/completions`
  const guard = await assertAiEndpointAllowed(cfg.baseUrl)
  if (!guard.ok) throw new Error(guard.reason)
  // 同一 session 先停旧流：避免两个请求同时往同一个气泡追加
  activeStreams.get(sessionId)?.abort(new Error('superseded'))
  const controller = new AbortController()
  activeStreams.set(sessionId, controller)
  const startedAt = Date.now()
  // 已成功推送到渲染端的 delta 字符数（用于失败时判断能否非流式回退）
  let pushedChars = 0
  // 空闲超时：每收到一段数据就重置计时（替代绝对总超时——
  // 慢模型/长回答超 2 分钟被硬切的问题）；总时长上限另行兜底
  let idleTimer: ReturnType<typeof setTimeout> | null = null
  const armIdle = (): void => {
    if (idleTimer) clearTimeout(idleTimer)
    idleTimer = setTimeout(
      () => controller.abort(new Error('AI 响应空闲超时')),
      STREAM_IDLE_TIMEOUT_MS
    )
  }
  armIdle()

  // 推送目标销毁时中止请求并抛出——由调用方识别，跳过非流式兜底（避免重复请求计费）
  const push = (chunk: AIStreamChunk): void => {
    if (target.isDestroyed()) {
      controller.abort(new Error('target window closed'))
      throw new Error('target window closed')
    }
    if (chunk.delta) pushedChars += chunk.delta.length
    try {
      target.send('ai:stream-chunk', { sessionId, ...chunk })
    } catch {
      controller.abort(new Error('target window closed'))
      throw new Error('target window closed')
    }
  }

  try {
    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(cfg)
        },
        body: JSON.stringify(buildChatBody(cfg, messages, true)),
        signal: controller.signal as never,
        agent: pinningAgentSelector()
      })
      if (!resp.ok) {
        const text = await resp.text().catch(() => '')
        throw new Error(`AI API ${resp.status}: ${text.slice(0, 200)}`)
      }
      if (!resp.body) throw new Error('AI API 返回空响应体')

      // node-fetch 的 body 是 Node Readable：转 Web 流保住下方 getReader() 消费形态
      const reader = Readable.toWeb(
        resp.body as unknown as import('node:stream').Readable
      ).getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let fullText = ''

      while (true) {
        if (Date.now() - startedAt > STREAM_MAX_TOTAL_MS) {
          // 必须显式 abort：不中止的话响应体流与 socket 保持打开直到 GC
          controller.abort(new Error('AI 响应超过总时长上限'))
          throw new Error('AI 响应超过总时长上限')
        }
        const { done, value } = (await reader.read()) as {
          done: boolean
          value?: Uint8Array
        }
        if (done) break
        armIdle()
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''
        for (const line of lines) {
          const trimmed = line.trim()
          if (!trimmed.startsWith('data:')) continue
          const payload = trimmed.slice(5).trim()
          if (payload === '[DONE]') {
            push({ delta: '', done: true })
            return fullText
          }
          try {
            const parsed = JSON.parse(payload) as {
              choices?: Array<{ delta?: { content?: string } }>
            }
            const delta = parsed.choices?.[0]?.delta?.content ?? ''
            if (delta) {
              fullText += delta
              push({ delta, done: false })
            }
          } catch (e) {
            // 批 7b 空 catch 清账（原注释：* 忽略非 JSON 行）
            log.debug('aiservice', '* 忽略非 JSON 行', e)
          }
        }
      }
      push({ delta: '', done: true })
      return fullText
    } catch (e) {
      const stopped =
        controller.signal.aborted &&
        (controller.signal.reason as Error | undefined)?.message === 'user-stop'
      throw new AIStreamError(e instanceof Error ? e.message : String(e), pushedChars, stopped)
    }
  } finally {
    if (idleTimer) clearTimeout(idleTimer)
    if (activeStreams.get(sessionId) === controller) activeStreams.delete(sessionId)
  }
}

/**
 * Agent 专用非流式请求：带 tools，解析 tool_calls。
 * 与 chatNonStream 共用鉴权/DNS 钉住/超时；区别只在请求体多了 tools、响应多解析 tool_calls。
 */
export async function chatWithTools(
  cfg: AIConfig,
  messages: AIChatMessage[],
  tools: Array<{ name: string; description: string; inputSchema: Record<string, unknown> }>,
  signal?: AbortSignal
): Promise<{ content: string; toolCalls: Array<{ id: string; name: string; arguments: string }> }> {
  const url = `${cfg.baseUrl.replace(/\/$/, '')}/chat/completions`
  const guard = await assertAiEndpointAllowed(cfg.baseUrl)
  if (!guard.ok) throw new Error(guard.reason)
  const body = buildChatBody(cfg, messages, false)
  if (tools.length > 0) {
    body.tools = tools.map((t) => ({
      type: 'function',
      function: {
        name: t.name.replace(/\./g, '_'),
        description: t.description,
        parameters: t.inputSchema
      }
    }))
    body.tool_choice = 'auto'
  }
  const timeout = AbortSignal.timeout(90_000)
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(cfg)
    },
    body: JSON.stringify(body),
    signal: combined as never,
    agent: pinningAgentSelector()
  })
  if (!resp.ok) {
    const text = await resp.text().catch(() => '')
    throw new Error(`AI API ${resp.status}: ${text.slice(0, 200)}`)
  }
  const data = (await resp.json()) as {
    choices?: Array<{
      message?: {
        content?: string | null
        tool_calls?: Array<{
          id?: string
          type?: string
          function?: { name?: string; arguments?: string }
        }>
      }
    }>
  }
  const message = data.choices?.[0]?.message
  const toolCalls = (message?.tool_calls ?? [])
    .map((c, i) => ({
      id: c.id || `call_${i}`,
      name: c.function?.name ?? '',
      arguments: c.function?.arguments ?? '{}'
    }))
    .filter((c) => c.name)
  return { content: message?.content ?? '', toolCalls }
}

// ─── 对话历史持久化 ───

function getSessions(): AIChatSession[] {
  return readKv<AIChatSession[]>(SESSIONS_KEY, [])
}

function saveSessions(sessions: AIChatSession[]): void {
  writeKv(SESSIONS_KEY, sessions)
}

/** 列出所有会话（按更新时间倒序） */
/**
 * 无界面执行一次提问（P-4④ Automations 用）。
 *
 * 与 ai:chat 的区别只有一个但很关键：这里没有 webContents 可推流，
 * 所以走非流式一次性拿结果；结果由调用方决定怎么落（写进会话、发通知或丢弃），
 * 本函数不碰任何窗口。
 */
export async function runPrompt(
  prompt: string
): Promise<{ ok: boolean; text: string; error?: string }> {
  const cfg = getAIConfig()
  if (!cfg.enabled) return { ok: false, text: '', error: 'AI 未启用' }
  if (!aiConfigUsable(cfg)) return { ok: false, text: '', error: 'AI 未配置完整' }
  const text = (prompt ?? '').trim()
  if (!text) return { ok: false, text: '', error: '提示词为空' }
  try {
    const messages: AIChatMessage[] = [
      { role: 'system', content: cfg.systemPrompt },
      { role: 'user', content: text }
    ]
    const answer = await chatNonStream(cfg, messages)
    return { ok: true, text: answer }
  } catch (error) {
    return { ok: false, text: '', error: (error as Error).message }
  }
}

/**
 * AI Quick Actions 的非流式兼容执行端（Sprint 1）。
 *
 * 动作面板现已改走 `ai:chat` 流式通道，可增量渲染并随时停止；这里保留
 * 旧的 `ai:runAction` IPC，供旧调用/回归测试使用，不再作为面板主路径。
 */
export async function runAIAction(req: AIRunActionRequest): Promise<AIRunActionResult> {
  const cfg = getAIConfig()
  if (!cfg.enabled) return { ok: false, text: '', error: 'AI 未启用' }
  if (!aiConfigUsable(cfg)) return { ok: false, text: '', error: 'AI 未配置完整' }

  const built = buildAIActionPrompt(req.actionId, req.context)
  if (!built.ok) return { ok: false, text: '', error: built.error ?? '无法构造提示词' }

  const startedAt = Date.now()
  try {
    const messages: AIChatMessage[] = [
      { role: 'system', content: `${cfg.systemPrompt}\n\n${AI_ACTION_SYSTEM_SUFFIX}` },
      { role: 'user', content: built.prompt }
    ]
    const answer = (await chatNonStream(cfg, messages)).trim()
    if (!answer) return { ok: false, text: '', error: '模型没有返回内容' }
    return {
      ok: true,
      text: answer,
      model: cfg.model,
      local: isLocalAiBaseUrl(cfg.baseUrl),
      elapsedMs: Date.now() - startedAt,
      promptChars: built.chars
    }
  } catch (error) {
    return { ok: false, text: '', error: (error as Error).message }
  }
}

/** 用户点“停止生成”：中止该会话的流式请求；没有进行中的流返回 false */
export function stopAIStream(sessionId: string): boolean {
  const controller = activeStreams.get(sessionId)
  if (!controller) return false
  controller.abort(new Error('user-stop'))
  return true
}

/** 把模型探测的 HTTP 状态翻译成用户能行动的错误，不甩裸状态码 */
function describeModelsHttpError(status: number, url: string): string {
  if (status === 401 || status === 403) return `认证失败（HTTP ${status}）：检查 API Key 是否正确`
  if (status === 404) return `端点路径不存在（HTTP 404）：检查 Base URL 是否漏了 /v1（${url}）`
  if (status >= 500) return `端点异常（HTTP ${status}）：服务方暂时不可用`
  return `端点回了 ${status}`
}

/**
 * 拉当前端点的模型列表（P-4①「BYOM」）。设置页那个「拉取模型」按钮的全部理由：
 * 用户填的是一个**地址**，不是我们目录里的某一项，不拉一下他就不知道自己写对没有。
 *
 * 三条口径：
 * - 地址按 provider 的 modelsPath 相对 **baseUrl** 解析（Ollama 的清单在 `/api/tags`，
 *   不在 `/v1` 下）；
 * - 解析按**响应形态**判断而不是按 provider 名（`{data:[{id}]}` 或 `{models:[{name}]}`）；
 * - 「200 但看不懂」必须是失败——空列表当成功会让用户以为端点一个模型都没有。
 */
export async function listModels(): Promise<{
  ok: boolean
  models: string[]
  error?: string
  url?: string
}> {
  const cfg = getAIConfig()
  const url = aiModelsUrl(cfg.baseUrl, modelsPathFor(cfg.provider))
  if (!url) return { ok: false, models: [], error: '没填服务地址' }
  const guard = await assertAiEndpointAllowed(cfg.baseUrl)
  if (!guard.ok) return { ok: false, models: [], error: guard.reason, url }
  const local = isLocalAiBaseUrl(cfg.baseUrl)
  try {
    const resp = await fetch(url, {
      headers: authHeaders(cfg),
      signal: AbortSignal.timeout(8000) as never,
      agent: pinningAgentSelector()
    })
    if (!resp.ok)
      return { ok: false, models: [], error: describeModelsHttpError(resp.status, url), url }
    let payload: unknown
    try {
      payload = await resp.json()
    } catch {
      return {
        ok: false,
        models: [],
        error: local ? `本地端点没起来（${cfg.baseUrl}）：回的不是 JSON` : '端点回的不是 JSON',
        url
      }
    }
    const models = parseModelList(payload)
    if (models.length === 0)
      return { ok: false, models: [], error: '端点没返回可识别的模型列表', url }
    return { ok: true, models, url }
  } catch (error) {
    const why = (error as Error).message
    return {
      ok: false,
      models: [],
      error: local
        ? `本地端点没起来（${cfg.baseUrl}）：${why}`
        : `网络不可达（${cfg.baseUrl}）：${why}`,
      url
    }
  }
}

export function listSessions(): AIChatSession[] {
  return getSessions().sort((a, b) => b.updatedAt - a.updatedAt)
}

/** 获取单个会话 */
export function getSession(id: string): AIChatSession | undefined {
  return getSessions().find((s) => s.id === id)
}

/** 保存/更新会话（自动截断消息数，自动生成标题） */
export function saveSession(session: AIChatSession): AIChatSession {
  const sessions = getSessions()
  const now = Date.now()
  // 截断消息数
  if (session.messages.length > MAX_MESSAGES_PER_SESSION) {
    session.messages = session.messages.slice(-MAX_MESSAGES_PER_SESSION)
  }
  // 自动生成标题（取第一条用户消息前 30 字）
  if (!session.title || session.title === '新对话') {
    const firstUser = session.messages.find((m) => m.role === 'user')
    session.title = firstUser ? firstUser.content.slice(0, 30) : '新对话'
  }
  session.updatedAt = now

  const idx = sessions.findIndex((s) => s.id === session.id)
  if (idx >= 0) {
    sessions[idx] = session
  } else {
    session.createdAt = session.createdAt || now
    sessions.unshift(session)
  }
  // 限制会话总数
  if (sessions.length > MAX_SESSIONS) {
    sessions.length = MAX_SESSIONS
  }
  saveSessions(sessions)
  return session
}

/** 删除会话 */
export function deleteSession(id: string): void {
  saveSessions(getSessions().filter((s) => s.id !== id))
}

/** 清空所有会话 */
export function clearSessions(): void {
  prefRepository.delete(SESSIONS_KEY)
}

// ─── 模型预设管理（BYO Model） ───

/** 列出所有模型预设 */
export function listModelPresets(): AIModelPreset[] {
  return getAIConfig().modelPresets ?? []
}

/** 保存模型预设（新增或更新） */
export async function saveModelPreset(preset: AIModelPreset): Promise<AIModelPreset[]> {
  const cfg = getAIConfig()
  const presets = [...(cfg.modelPresets ?? [])]
  const idx = presets.findIndex((p) => p.id === preset.id)
  if (idx >= 0) {
    presets[idx] = preset
  } else {
    presets.push(preset)
  }
  await setAIConfig({ modelPresets: presets })
  return presets
}

/** 删除模型预设 */
export async function deleteModelPreset(id: string): Promise<AIModelPreset[]> {
  const cfg = getAIConfig()
  const presets = (cfg.modelPresets ?? []).filter((p) => p.id !== id)
  await setAIConfig({ modelPresets: presets })
  return presets
}

/** 应用预设：将预设的 baseUrl/model/apiKey/provider/capabilities 写入当前配置 */
export async function applyModelPreset(id: string): Promise<AIConfig | null> {
  const cfg = getAIConfig()
  const preset = (cfg.modelPresets ?? []).find((p) => p.id === id)
  if (!preset) return null
  // 预设若带 provider / capabilities 必须一并切过去：只写地址和模型会留下旧
  // provider（DeepSeek 专属 thinking 参数会发给别家）且 tools 能力标记不生效
  const provider = findProvider(preset.provider)
  const capabilities = preset.capabilities ? sanitizeCapabilities(preset.capabilities) : undefined
  return setAIConfig({
    baseUrl: preset.baseUrl,
    model: preset.model,
    apiKey: preset.apiKey || cfg.apiKey,
    ...(provider ? { provider: provider.id } : {}),
    ...(capabilities ? { capabilities } : {})
  })
}

/**
 * 渲染端回传用的脱敏配置（B40）：apiKey 恒为 ''，只带 hasApiKey 标记
 * （预设同理）。真值只在主进程内部消费（chat/listModels/applyModelPreset）。
 */
export function getAIConfigMasked(): AIConfig {
  const cfg = getAIConfig()
  return {
    ...cfg,
    apiKey: '',
    hasApiKey: !!cfg.apiKey,
    modelPresets: (cfg.modelPresets ?? []).map((p) => ({ ...p, apiKey: '', hasApiKey: !!p.apiKey }))
  }
}

/** 注册 AI IPC 处理器 */
export function registerAIIpc(): void {
  typedHandle('ai:getConfig', () => getAIConfigMasked())

  typedHandle('ai:setConfig', (_e, req) => setAIConfig(req.patch))

  typedHandle('ai:isConfigured', () => isAIConfigured())
  // 前台上下文（P-4⑤ 第一层）：只读应用名 + 窗口标题，不碰剪贴板/不抓屏。
  // 开关在 AI 页且默认关闭；未授权时返回可解释的 accessibility-denied。
  typedHandle('ai:frontmostContext', () => readFrontmostContext())
  // AI Quick Actions（Sprint 1）：动作面板一次请求拿完整结果
  typedHandle('ai:runAction', (_event, req) => runAIAction(req))
  // 停止生成：按 sessionId 中止流式请求
  typedHandle('ai:stop', (_event, req) => stopAIStream(req.sessionId))
  // 「拉取模型」（P-4① BYOM）：填的是地址，不拉一下用户不知道自己写对没有
  typedHandle('ai:listModels', () => listModels())

  // ─── 对话历史 IPC ───
  typedHandle('ai:listSessions', () => listSessions())
  typedHandle('ai:getSession', (_e, req) => getSession(req.id) ?? null)
  typedHandle('ai:saveSession', (_e, session: AIChatSession) => saveSession(session))
  typedHandle('ai:deleteSession', (_e, req) => {
    deleteSession(req.id)
    return true
  })
  typedHandle('ai:clearSessions', () => {
    clearSessions()
    return true
  })

  // ─── 模型预设 IPC ───
  typedHandle('ai:extractContext', (_e, req) =>
    extractContext(req.context, { ...(req.maxChars ? { maxChars: req.maxChars } : {}) })
  )
  typedHandle('ai:listPresets', () => listModelPresets())
  typedHandle('ai:savePreset', (_e, req) => saveModelPreset(req.preset))
  typedHandle('ai:deletePreset', (_e, req) => deleteModelPreset(req.id))
  typedHandle('ai:applyPreset', (_e, req) => applyModelPreset(req.id))

  /**
   * 流式聊天：渲染端传入 sessionId 用于区分多次对话，
   * 主进程通过 ai:stream-chunk 事件推送增量。
   */
  typedHandle(
    'ai:chat',
    async (event, payload: { sessionId: string; messages: AIChatMessage[] }) => {
      const cfg = getAIConfig()
      if (!isAIConfigured()) {
        return { ok: false, error: 'AI 未配置：请在设置中填写 API Key' }
      }
      const { sessionId, messages } = payload
      if (!Array.isArray(messages) || messages.length === 0) {
        return { ok: false, error: '消息为空' }
      }
      try {
        const full = await chatStream(cfg, messages, event.sender, sessionId)
        return { ok: true, text: full }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        // 用户主动停止：不要回退非流式（会重新发一次请求），也不弹错误
        if (err instanceof AIStreamError && err.stopped) {
          event.sender.send('ai:stream-chunk', {
            sessionId,
            delta: '',
            done: true,
            stopped: true
          })
          return { ok: false, error: '已停止' }
        }
        // 推送目标已销毁：没有渲染端在等结果，回退请求只会白花一次 API 费用
        if (event.sender.isDestroyed()) {
          return { ok: false, error: '窗口已关闭' }
        }
        // 已向渲染端推送过部分内容：回退非流式会把完整文本整段重发，渲染端
        // 累加后前缀重复——只能终止流并报告错误
        const pushed = err instanceof AIStreamError ? err.pushedChars : 0
        if (pushed > 0) {
          event.sender.send('ai:stream-chunk', { sessionId, delta: '', done: true, error: msg })
          return { ok: false, error: msg }
        }
        // 流式失败且尚未推送任何内容 → 回退非流式（一次性返回完整响应）
        try {
          const full = await chatNonStream(cfg, messages)
          event.sender.send('ai:stream-chunk', { sessionId, delta: full, done: true })
          return { ok: true, text: full }
        } catch {
          event.sender.send('ai:stream-chunk', { sessionId, delta: '', done: true, error: msg })
          return { ok: false, error: msg }
        }
      }
    }
  )
}
