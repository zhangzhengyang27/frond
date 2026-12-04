/**
 * Frond · AI 工具契约（WP4-01）
 *
 * 工具是模型能调用的最小动作单位。本文件只放**两端共用**的纯数据与校验：
 * - 工具声明（名称/描述/JSON Schema/风险等级/来源）
 * - 参数校验与多余字段丢弃
 * - 调用/结果形状
 *
 * 真正的执行器在 `src/main/ai/tools/`：它要碰数据库、文件系统、网络，
 * 不能进渲染端 bundle。
 */

export type ToolRisk = 'read' | 'write' | 'destructive' | 'external'
export type ToolSource = 'builtin' | 'command' | 'plugin' | 'mcp'

export interface AIToolSpec {
  name: string
  title: string
  description: string
  /** 只支持 object 根节点；值用 JSON Schema 子集（string/number/integer/boolean/array/object） */
  inputSchema: Record<string, unknown>
  risk: ToolRisk
  source: ToolSource
  /** 配置里显式允许的工具：跳过审批（destructive 除外） */
  autoApprove?: boolean
  /** 来源是 MCP 时带上服务器信息，审批卡要显示「谁提供的工具」与连通目标 */
  serverId?: string
  serverLabel?: string
  target?: 'local' | 'remote'
}

export interface AIToolCall {
  id: string
  name: string
  arguments: string
}

export interface AIToolResult {
  ok: boolean
  /** 回给模型的紧凑文本；错误也走这里，保持 tool 消息始终存在 */
  content: string
  /** 给 UI/trace 的结构化数据，已脱敏 */
  data?: unknown
  error?: string
  risk?: ToolRisk
  /** 被拒绝执行（审批拒绝/策略拦截），不是工具自身报错 */
  denied?: boolean
}

export interface AIToolContext {
  taskId: string
  workspace?: string
  signal?: AbortSignal
  /** 审批回调：只有需要审批的工具会调用；返回 false 即拒绝 */
  approve?: (call: AIToolCall, spec: AIToolSpec) => Promise<boolean>
}

/** 工具输出上限：防止一个网页/一份日志把上下文撑爆 */
export const AI_TOOL_RESULT_MAX_CHARS = 12_000
/** 单次工具执行超时 */
export const AI_TOOL_TIMEOUT_MS = 15_000

export type JsonSchema = Record<string, unknown>

export interface ToolArgsValidation {
  ok: boolean
  value: Record<string, unknown>
  errors: string[]
  /** 被丢弃的多余字段名（用于 trace 与测试） */
  dropped: string[]
}

function asSchema(value: unknown): JsonSchema | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonSchema)
    : null
}

function typeOf(value: unknown): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return typeof value
}

/**
 * 校验并清洗参数。
 *
 * 设计取舍：只实现本仓工具真正用到的 JSON Schema 子集，不引第三方 schema 库。
 * 未声明的字段一律丢弃（模型很爱多塞 `reason`/`explanation`）；
 * 未知类型关键字不做“宽松放行”，直接报错——静默忽略会让工具拿错参数。
 */
export function validateToolArguments(
  schema: JsonSchema,
  input: unknown
): ToolArgsValidation {
  const errors: string[] = []
  const dropped: string[] = []
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, value: {}, errors: ['arguments 必须是 JSON 对象'], dropped }
  }
  const source = input as Record<string, unknown>
  const props = asSchema(schema.properties) ?? {}
  const required = Array.isArray(schema.required)
    ? schema.required.filter((v): v is string => typeof v === 'string')
    : []
  const out: Record<string, unknown> = {}

  for (const key of required) {
    if (!(key in source)) errors.push(`缺少必填参数 ${key}`)
  }
  for (const [key, raw] of Object.entries(source)) {
    const propSchema = asSchema(props[key])
    if (!propSchema) {
      dropped.push(key)
      continue
    }
    const cleaned = validateValue(key, propSchema, raw, errors)
    if (cleaned !== undefined) out[key] = cleaned
  }
  return { ok: errors.length === 0, value: out, errors, dropped }
}

function validateValue(
  key: string,
  schema: JsonSchema,
  raw: unknown,
  errors: string[]
): unknown {
  const expected = typeof schema.type === 'string' ? schema.type : undefined
  if (expected && !typeMatches(expected, raw)) {
    errors.push(`参数 ${key} 应为 ${expected}，实际是 ${typeOf(raw)}`)
    return undefined
  }
  if (expected === 'string') {
    let text = raw as string
    if (typeof schema.maxLength === 'number' && text.length > schema.maxLength) {
      text = text.slice(0, schema.maxLength)
    }
    if (Array.isArray(schema.enum) && !schema.enum.includes(text)) {
      errors.push(`参数 ${key} 只能是 ${schema.enum.join(' / ')}`)
      return undefined
    }
    return text
  }
  if (expected === 'number' || expected === 'integer') {
    let n = Number(raw)
    if (expected === 'integer') n = Math.trunc(n)
    if (typeof schema.minimum === 'number') n = Math.max(schema.minimum, n)
    if (typeof schema.maximum === 'number') n = Math.min(schema.maximum, n)
    return n
  }
  if (expected === 'boolean') return Boolean(raw)
  if (expected === 'array') {
    if (!Array.isArray(raw)) return undefined
    const itemSchema = asSchema(schema.items)
    const maxItems = typeof schema.maxItems === 'number' ? schema.maxItems : undefined
    const list = maxItems ? raw.slice(0, maxItems) : raw
    if (!itemSchema) return list
    return list.map((item, i) => {
      const cleaned = validateValue(`${key}[${i}]`, itemSchema, item, errors)
      return cleaned
    })
  }
  if (expected === 'object') {
    const nested = validateToolArguments(schema, raw)
    if (!nested.ok) errors.push(...nested.errors.map((e) => `${key}.${e}`))
    return nested.value
  }
  return raw
}

function typeMatches(type: string, value: unknown): boolean {
  if (type === 'integer') return typeof value === 'number' && Number.isFinite(value)
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value)
  return typeOf(value) === type
}

/** 截断工具输出，保留尾部错误信息更可能出现的部分 */
export function capToolResult(text: string, max = AI_TOOL_RESULT_MAX_CHARS): string {
  if (text.length <= max) return text
  const head = text.slice(0, Math.floor(max * 0.8))
  const tail = text.slice(-Math.floor(max * 0.15))
  return `${head}\n…（工具输出过长，已截断 ${text.length - max} 字）…\n${tail}`
}
