/**
 * Frond · AI 工具注册表（WP4-01）
 *
 * 安全边界：
 * - 工具名白名单；模型传什么名字都只能命中已注册项
 * - 参数按 spec 的 JSON Schema 清洗，多余字段丢弃
 * - 只读工具自动执行；写/外部/破坏性工具必须经 ctx.approve
 * - 单次超时、输出截断、错误归一化
 *
 * 这里不接 shell、不做 eval：工具是编译期写死的函数，
 * 模型只能选工具 + 填参数，不能注入代码。
 */
import type {
  AIToolCall,
  AIToolContext,
  AIToolResult,
  AIToolSpec,
  ToolRisk
} from '../../../shared/aiTools'
import {
  AI_TOOL_RESULT_MAX_CHARS,
  AI_TOOL_TIMEOUT_MS,
  capToolResult,
  validateToolArguments
} from '../../../shared/aiTools'
import { notesRepository } from '../../db/repos/NotesRepository'
import { snippetRepository } from '../../db/repos/SnippetRepository'
import { reminderService } from '../../services/ReminderService'
import { calendarService } from '../../services/CalendarService'
import { clipboardHistory } from '../../services/ClipboardHistoryService'
import { pomodoroStore } from '../../stores'
import { searchFiles } from '../../modules/fileSearch'
import { rm, stat, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import {
  backupBeforeWrite,
  checkDeletable,
  checkWritablePath,
  defaultBackupDir,
  ensureParentDir,
  type WriteGatePolicy
} from './safety'

export interface WriteResult {
  path: string
  bytes?: number
  backupPath?: string | null
  deleted?: boolean
}

export interface ToolDeps {
  searchNotes(query: string, limit: number): Array<Record<string, unknown>>
  getNote(id: string): Record<string, unknown> | null
  searchSnippets(query: string, limit: number): Array<Record<string, unknown>>
  clipboardRecent(limit: number, kind?: string): Array<Record<string, unknown>>
  calendarToday(): Promise<Array<Record<string, unknown>>>
  reminders(includeCompleted: boolean): Array<Record<string, unknown>>
  focusStats(): Record<string, unknown>
  searchFiles(
    query: string,
    limit: number,
    mode: 'name' | 'content'
  ): Promise<Array<Record<string, unknown>>>
  /** DG-3=C：写/删由调用方注入，测试可换临时目录；未注入时返回“写入不可用” */
  writeFile?(
    path: string,
    content: string,
    overwrite: boolean,
    workspace: string | undefined
  ): Promise<WriteResult>
  deleteFile?(
    path: string,
    confirmDelete: boolean,
    workspace: string | undefined
  ): Promise<WriteResult>
}

/** 默认写入根：任务显式 workspace 优先，否则用户文档目录 */
async function defaultWriteRoot(workspace?: string): Promise<string> {
  if (workspace?.trim()) return resolve(workspace)
  const { app } = await import('electron')
  return app.getPath('documents')
}

async function writeBackupDir(): Promise<string> {
  const { app } = await import('electron')
  return defaultBackupDir(app.getPath('userData'))
}

function truncate(text: string, max = 240): string {
  return text.length > max ? `${text.slice(0, max)}…` : text
}

export async function writeText(
  path: string,
  content: string,
  overwrite: boolean,
  workspace?: string,
  backupDir?: string
): Promise<WriteResult> {
  const root = await defaultWriteRoot(workspace)
  const policy: WriteGatePolicy = { roots: [root], allowDelete: false }
  const check = await checkWritablePath(path, policy)
  if (!check.ok || !check.path) throw new Error(check.reason ?? '路径不允许写入')
  if (resolve(check.path) === resolve(root)) throw new Error('不能把目录当文件写')
  const info = await stat(check.path).catch(() => null)
  if (info?.isDirectory()) throw new Error('目标是目录，不能写入')
  if (info && !overwrite) throw new Error('文件已存在；覆盖需要 overwrite=true')
  const backupPath = info
    ? await backupBeforeWrite(check.path, backupDir ?? (await writeBackupDir()))
    : null
  await ensureParentDir(check.path)
  await writeFile(check.path, content, 'utf8')
  const after = await stat(check.path)
  return { path: check.path, bytes: after.size, backupPath }
}

export async function deleteText(
  path: string,
  confirmDelete: boolean,
  workspace?: string,
  backupDir?: string
): Promise<WriteResult> {
  const root = await defaultWriteRoot(workspace)
  const policy: WriteGatePolicy = { roots: [root], allowDelete: true }
  const check = await checkDeletable(path, policy, confirmDelete)
  if (!check.ok || !check.path) throw new Error(check.reason ?? '路径不允许删除')
  if (resolve(check.path) === resolve(root)) throw new Error('不能删除工作区根目录')
  const info = await stat(check.path).catch(() => null)
  if (!info?.isFile()) throw new Error('目标不存在或不是文件')
  const backupPath = await backupBeforeWrite(check.path, backupDir ?? (await writeBackupDir()))
  await rm(check.path)
  return { path: check.path, deleted: true, backupPath }
}

export const defaultToolDeps: ToolDeps = {
  searchNotes(query, limit) {
    const q = query.trim()
    return notesRepository
      .getNotes({ isDeleted: false, ...(q ? { search: q } : {}) })
      .slice(0, limit)
      .map((n) => ({
        id: n.id,
        title: n.title,
        excerpt: truncate(n.content),
        updatedAt: n.updatedAt,
        pinned: n.isPinned
      }))
  },
  getNote(id) {
    const note = notesRepository.getNoteById(id)
    if (!note || note.isDeleted) return null
    return {
      id: note.id,
      title: note.title,
      content: truncate(note.content, 6000),
      updatedAt: note.updatedAt,
      pinned: note.isPinned
    }
  },
  searchSnippets(query, limit) {
    const q = query.trim()
    return snippetRepository
      .getSnippets({ isDeleted: false, ...(q ? { search: q } : {}) })
      .slice(0, limit)
      .map((s) => ({
        id: s.id,
        name: s.name,
        description: s.description ?? '',
        language: s.contents[0]?.language ?? '',
        contents: s.contents.slice(0, 3).map((c) => ({
          label: c.label,
          value: truncate(c.value, 300)
        }))
      }))
  },
  clipboardRecent(limit, kind) {
    return clipboardHistory
      .list()
      .filter((item) => !kind || item.kind === kind)
      .slice(0, limit)
      .map((item) => ({
        id: item.id,
        kind: item.kind,
        text: item.text ? truncate(item.text, 300) : undefined,
        paths: item.paths?.slice(0, 5),
        createdAt: item.createdAt,
        pinned: !!item.pinned
      }))
  },
  async calendarToday() {
    const { auth, events } = await calendarService.getSchedule(1)
    if (auth !== 'authorized') return []
    return events.map((e) => ({
      title: e.title,
      startMs: e.startMs,
      endMs: e.endMs,
      allDay: e.isAllDay,
      meetingUrl: e.meeting?.url ?? null
    }))
  },
  reminders(includeCompleted) {
    return reminderService
      .list({ isDeleted: false })
      .filter((r) => includeCompleted || !r.isCompleted)
      .slice(0, 30)
      .map((r) => ({
        id: r.id,
        title: r.title,
        notes: truncate(r.notes, 200),
        dueAt: r.dueAt,
        remindAt: r.remindAt,
        completed: r.isCompleted
      }))
  },
  focusStats() {
    const stats = pomodoroStore.getStatistics()
    return {
      today: stats.today,
      week: stats.week,
      month: stats.month
    }
  },
  async searchFiles(query, limit, mode) {
    const result = await searchFiles(query, limit, { mode })
    return result.items.slice(0, limit).map((h) => ({
      path: h.path,
      name: h.name,
      dir: h.dir
    }))
  },
  writeFile(path, content, overwrite, workspace) {
    return writeText(path, content, overwrite, workspace)
  },
  deleteFile(path, confirmDelete, workspace) {
    return deleteText(path, confirmDelete, workspace)
  }
}

function spec(
  name: string,
  title: string,
  description: string,
  inputSchema: Record<string, unknown>,
  risk: ToolRisk = 'read'
): AIToolSpec {
  return { name, title, description, inputSchema, risk, source: 'builtin' }
}

/** JSON Schema 只写本仓用到的子集；默认值由执行器补，schema 里保留 default 给模型看 */
export function builtinToolSpecs(): AIToolSpec[] {
  return [
    spec(
      'notes.search',
      '搜索笔记',
      '按关键词搜索用户笔记的标题与正文，返回摘要列表。用户问“我之前记过什么/找某条笔记”时用。',
      {
        type: 'object',
        properties: {
          query: { type: 'string', description: '关键词，可为空表示最近笔记', maxLength: 200 },
          limit: {
            type: 'integer',
            description: '返回条数，1-20',
            minimum: 1,
            maximum: 20,
            default: 10
          }
        },
        required: ['query']
      }
    ),
    spec(
      'notes.get',
      '读取笔记全文',
      '按 id 读取一条笔记的完整内容。通常先用 notes.search 拿 id。',
      {
        type: 'object',
        properties: { id: { type: 'string', description: '笔记 id', maxLength: 100 } },
        required: ['id']
      }
    ),
    spec('snippets.search', '搜索代码片段', '搜索用户的代码片段库，返回名称、语言和内容摘要。', {
      type: 'object',
      properties: {
        query: { type: 'string', description: '关键词', maxLength: 200 },
        limit: {
          type: 'integer',
          description: '返回条数，1-20',
          minimum: 1,
          maximum: 20,
          default: 10
        }
      },
      required: ['query']
    }),
    spec(
      'clipboard.recent',
      '读取剪贴板历史',
      '读取最近的剪贴板记录（文本/链接/文件路径），用于“我刚才复制了什么”。',
      {
        type: 'object',
        properties: {
          limit: {
            type: 'integer',
            description: '返回条数，1-20',
            minimum: 1,
            maximum: 20,
            default: 10
          },
          kind: {
            type: 'string',
            description: '可选类型过滤',
            enum: ['text', 'link', 'files', 'image']
          }
        }
      }
    ),
    spec('calendar.today', '读取今日日程', '读取今天剩余的日历事件（标题、起止时间、会议链接）。', {
      type: 'object',
      properties: {}
    }),
    spec('reminders.list', '读取提醒', '列出提醒事项，默认只返回未完成的。', {
      type: 'object',
      properties: {
        includeCompleted: { type: 'boolean', description: '是否包含已完成', default: false }
      }
    }),
    spec('focus.stats', '读取专注统计', '读取番茄钟今日/本周/本月的专注时长与完成数。', {
      type: 'object',
      properties: {}
    }),
    spec(
      'files.search',
      '搜索本地文件',
      '按文件名或内容搜索本地文件，返回路径。只在用户明确要找文件时用。',
      {
        type: 'object',
        properties: {
          query: { type: 'string', description: '文件名或内容关键词', maxLength: 200 },
          limit: {
            type: 'integer',
            description: '返回条数，1-20',
            minimum: 1,
            maximum: 20,
            default: 10
          },
          mode: {
            type: 'string',
            description: 'name=文件名，content=文件内容',
            enum: ['name', 'content'],
            default: 'name'
          }
        },
        required: ['query']
      }
    ),
    spec(
      'files.write',
      '写入文本文件',
      '把文本写入工作区内的文件。默认不覆盖已存在文件；覆盖前会自动备份。该工具每次执行都需要用户审批。',
      {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: '目标文件绝对路径（必须在工作区内）',
            maxLength: 4096
          },
          content: { type: 'string', description: 'UTF-8 文本内容', maxLength: 200000 },
          overwrite: {
            type: 'boolean',
            description: '文件存在时是否覆盖（先备份）',
            default: false
          }
        },
        required: ['path', 'content']
      },
      'write'
    ),
    spec(
      'files.delete',
      '删除文件',
      '删除工作区内的一个文件。必须先备份，且模型要显式传 confirmDelete=true；该工具永远需要用户审批，无法用“本工作区总是允许”跳过。',
      {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: '目标文件绝对路径（必须在工作区内）',
            maxLength: 4096
          },
          confirmDelete: { type: 'boolean', description: '二次确认，必须为 true', default: false }
        },
        required: ['path']
      },
      'destructive'
    )
  ]
}

export type Executor = (args: Record<string, unknown>, ctx: AIToolContext) => Promise<unknown>

function executors(deps: ToolDeps): Record<string, Executor> {
  return {
    'notes.search': async (a) => deps.searchNotes(String(a.query ?? ''), Number(a.limit ?? 10)),
    'notes.get': async (a) => deps.getNote(String(a.id ?? '')),
    'snippets.search': async (a) =>
      deps.searchSnippets(String(a.query ?? ''), Number(a.limit ?? 10)),
    'clipboard.recent': async (a) =>
      deps.clipboardRecent(Number(a.limit ?? 10), a.kind ? String(a.kind) : undefined),
    'calendar.today': async () => deps.calendarToday(),
    'reminders.list': async (a) => deps.reminders(Boolean(a.includeCompleted)),
    'focus.stats': async () => deps.focusStats(),
    'files.search': async (a) =>
      deps.searchFiles(
        String(a.query ?? ''),
        Number(a.limit ?? 10),
        a.mode === 'content' ? 'content' : 'name'
      ),
    'files.write': async (a, ctx) => {
      if (!deps.writeFile) throw new Error('写入工具未启用')
      return deps.writeFile(
        String(a.path ?? ''),
        String(a.content ?? ''),
        a.overwrite === true,
        ctx.workspace
      )
    },
    'files.delete': async (a, ctx) => {
      if (!deps.deleteFile) throw new Error('删除工具未启用')
      return deps.deleteFile(String(a.path ?? ''), a.confirmDelete === true, ctx.workspace)
    }
  }
}

function normalizeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  // 不把堆栈/绝对路径以外的内部细节甩给模型；路径本身是用户数据，保留。
  return message.slice(0, 500)
}

async function withTimeout<T>(promise: Promise<T>, ms: number, signal?: AbortSignal): Promise<T> {
  if (signal?.aborted) throw new Error('任务已停止')
  let timer: ReturnType<typeof setTimeout> | null = null
  // 工具正常完成后要摘掉 abort 监听：任务级 signal 存活到整个任务结束，
  // 不清理会随工具调用次数累积监听器
  let cleanupAbort: () => void = () => {}
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`工具执行超时（${ms}ms）`)), ms)
  })
  const abort = new Promise<never>((_, reject) => {
    if (!signal) return
    const onAbort = (): void => reject(new Error('任务已停止'))
    signal.addEventListener('abort', onAbort, { once: true })
    cleanupAbort = () => signal.removeEventListener('abort', onAbort)
  })
  try {
    return await Promise.race([promise, timeout, abort])
  } finally {
    if (timer) clearTimeout(timer)
    cleanupAbort()
  }
}

export class ToolRegistry {
  private readonly specs = new Map<string, AIToolSpec>()
  private readonly exec = new Map<string, Executor>()

  constructor(
    specs: AIToolSpec[],
    executors: Record<string, Executor>,
    private readonly timeoutMs = AI_TOOL_TIMEOUT_MS
  ) {
    for (const s of specs) {
      this.specs.set(s.name, s)
      const fn = executors[s.name]
      if (fn) this.exec.set(s.name, fn)
    }
  }

  list(): AIToolSpec[] {
    return [...this.specs.values()]
  }

  /**
   * 整组替换某一来源的工具（MCP 每次连接/配置变化后重建）。
   * 先删旧集合，避免服务器被移除后旧工具仍留在模型可选列表里。
   */
  replaceSource(
    source: AIToolSpec['source'],
    specs: AIToolSpec[],
    executors: Record<string, Executor>
  ): void {
    for (const [name, spec] of this.specs) {
      if (spec.source !== source) continue
      this.specs.delete(name)
      this.exec.delete(name)
    }
    for (const spec of specs) {
      this.specs.set(spec.name, spec)
      const fn = executors[spec.name]
      if (fn) this.exec.set(spec.name, fn)
    }
  }

  get(name: string): AIToolSpec | undefined {
    return this.specs.get(name)
  }

  /** 供 OpenAI tools 参数使用；限制数量，避免一次塞太多 */
  toOpenAITools(limit = 24): Array<Record<string, unknown>> {
    return this.list()
      .slice(0, limit)
      .map((s) => ({
        type: 'function',
        function: {
          name: s.name.replace(/\./g, '_'),
          description: s.description,
          parameters: s.inputSchema
        }
      }))
  }

  /** OpenAI 函数名不允许点号；回调用它还原注册名 */
  resolveCallName(apiName: string): string {
    return this.list().find((s) => s.name.replace(/\./g, '_') === apiName)?.name ?? apiName
  }

  async execute(call: AIToolCall, ctx: AIToolContext): Promise<AIToolResult> {
    const name = this.resolveCallName(call.name)
    const spec = this.specs.get(name)
    if (!spec) {
      return { ok: false, content: `未知工具：${call.name}`, error: 'unknown-tool' }
    }
    let parsed: unknown
    try {
      parsed = call.arguments ? JSON.parse(call.arguments) : {}
    } catch {
      return {
        ok: false,
        content: '工具参数不是合法 JSON',
        error: 'bad-arguments',
        risk: spec.risk
      }
    }
    const validated = validateToolArguments(spec.inputSchema, parsed)
    if (!validated.ok) {
      return {
        ok: false,
        content: `参数不合法：${validated.errors.join('；')}`,
        error: 'bad-arguments',
        risk: spec.risk
      }
    }
    if (spec.risk !== 'read' && (spec.risk === 'destructive' || !spec.autoApprove)) {
      if (!ctx.approve) {
        return {
          ok: false,
          content: '该工具需要审批，但当前任务没有审批通道',
          error: 'approval-required',
          denied: true,
          risk: spec.risk
        }
      }
      const allowed = await ctx.approve(call, spec)
      if (!allowed) {
        return {
          ok: false,
          content: '用户拒绝了该工具调用',
          error: 'denied',
          denied: true,
          risk: spec.risk
        }
      }
    }
    const fn = this.exec.get(name)
    if (!fn) return { ok: false, content: '工具没有执行器', error: 'no-executor', risk: spec.risk }
    try {
      const data = await withTimeout(fn(validated.value, ctx), this.timeoutMs, ctx.signal)
      const text = capToolResult(JSON.stringify(data, null, 2), AI_TOOL_RESULT_MAX_CHARS)
      return { ok: true, content: text || '（无结果）', data, risk: spec.risk }
    } catch (error) {
      return {
        ok: false,
        content: normalizeError(error),
        error: normalizeError(error),
        risk: spec.risk
      }
    }
  }
}

export function createDefaultToolRegistry(deps: ToolDeps = defaultToolDeps): ToolRegistry {
  return new ToolRegistry(builtinToolSpecs(), executors(deps))
}

export const toolRegistry = createDefaultToolRegistry()
