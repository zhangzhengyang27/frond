/**
 * Frond · 剪贴板历史服务（阶段B：胶囊「剪贴板历史」内联页）
 *
 * 主进程轮询系统剪贴板（1s），捕获文本 / 图片 / 文件变更：
 * - 文本：readText() 非空即比对指纹去重；内容为 http(s) URL 时 kind 记为 link
 * - 图片：仅在无文本且 availableFormats 含 image 时，用 8px 缩略图做廉价指纹，
 *   变更时才 toPNG 落盘到 userData/clipboard-history/
 * - 文件：mac 读 NSFilenamesPboardType（plist），win 读 FileNameW（单文件）
 * - 容量：最多 200 条，图片文件最多 50 张；置顶条目不受容量/保留期淘汰
 *
 * 持久化：条目索引原子写入同目录 index.json，启动时恢复（图片文件缺失的
 * 条目剔除），保留期 90 天（2026-09-28 对齐 Raycast 免费档上限 3 个月），到期条目启动时清理。
 *
 * 隐私：历史仅驻本机（内存 + userData/clipboard-history），不参与任何同步；
 * 清空按钮会立即删除索引与全部图片文件。
 */
import { execFile } from 'child_process'
import { app, clipboard, nativeImage } from 'electron'
import { createHash } from 'crypto'
import { join } from 'path'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
  renameSync,
  rmSync
} from 'fs'
import plist from 'plist'
import { encryptText, decryptText } from '../utils/crypto'
import { log } from './LogService'

/** P1-6：敏感应用屏蔽默认列表（密码管理器等） */
const DEFAULT_BLOCKED_APPS = ['钥匙串访问', '密码', '1Password', 'Bitwarden', 'KeePass']

import type { ClipboardHistoryItem, ClipboardItemKind } from '../../shared/wire/system'
export type { ClipboardHistoryItem, ClipboardItemKind } from '../../shared/wire/system'

const MAX_ITEMS = 200
const MAX_IMAGE_FILES = 50
const POLL_MS = 1000
/** 单条文本上限（字符）：超限不入历史——大文本入账后每次 persist 都全量重加密 */
const MAX_TEXT_CHARS = 512 * 1024
/** 历史保留期：90 天（Raycast Free 上限 3 个月，2026-09-28 对齐；置顶条目不受限） */
const RETENTION_MS = 90 * 24 * 60 * 60 * 1000

const URL_RE = /^https?:\/\/\S+$/i
/** B41-1：formats 签名不变时，图片指纹复查的最小间隔（大图驻留从每秒一次全量
 * 拷贝降到 1/5；Electron 剪贴板无 changeCount，这是不引原生依赖下的务实节流） */
const IMAGE_RECHECK_MS = 5000

export class ClipboardHistoryService {
  private items: ClipboardHistoryItem[] = []
  private timer: ReturnType<typeof setInterval> | null = null
  private lastTextFingerprint = ''
  private lastImageFingerprint = ''
  private lastFilesFingerprint = ''
  /** B41-1：图片轮询节流状态（formats 签名 + 上次真实 readImage 时刻） */
  private lastImageFormatsKey = ''
  private lastImageReadAt = 0
  private dir = ''
  private enabled = true
  /** P1-6：依次粘贴的当前索引（从选中条目开始，每次 ⌘V 后递增） */
  private pasteSeqIndex = -1
  /** P1-6：OCR 工作标记（避免并发处理） */
  private ocrProcessing = false
  /** OCR 待处理队列（处理期间新到的图片排队，不再静默丢弃） */
  private ocrQueue: Array<{ id: string; filePath: string }> = []
  /** 轮询重入保护（前台应用查询改为异步后，防止上一轮未完成时叠加） */
  private pollBusy = false
  /** 屏蔽应用列表缓存（避免每秒读盘；setBlockedApps 时失效） */
  private blockedAppsCache: string[] | null = null
  /** persist 合并写定时器（每次复制全量重加密+写盘是主进程周期性停顿源，B41） */
  private persistTimer: ReturnType<typeof setTimeout> | null = null
  /** WP2-02：系统捕获期间暂停入账，读完后 resync 把还原内容记为已见 */
  private suppressUntil = 0

  start(): void {
    this.dir = join(app.getPath('userData'), 'clipboard-history')
    mkdirSync(this.dir, { recursive: true })
    this.enabled = this.readEnabled()
    if (!this.enabled) return
    if (this.timer) return
    this.loadPersisted()
    // 启动时把当前剪贴板内容纳入历史，避免首次复制被指纹误判
    this.lastTextFingerprint = this.fingerprintText(clipboard.readText())
    this.timer = setInterval(() => {
      void this.poll()
    }, POLL_MS)
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
    // 退出前把挂着的合并写落盘（防抖窗口 ≤300ms 内的历史不丢）
    if (this.persistTimer) {
      clearTimeout(this.persistTimer)
      this.persistTimer = null
      this.persist()
    }
  }

  setEnabled(on: boolean): void {
    this.enabled = on
    try {
      writeFileSync(this.enabledPath(), JSON.stringify({ enabled: on }))
    } catch (e) {
      // 批 7b 空 catch 清账（原注释：* 持久化失败不影响本次会话）
      log.debug('clipboard-history-service', '* 持久化失败不影响本次会话', e)
    }
    if (on) {
      this.start()
    } else {
      this.stop()
    }
  }

  getEnabled(): { enabled: boolean; supported: boolean } {
    return { enabled: this.enabled, supported: true }
  }

  // ───── P1-6：敏感应用屏蔽 ─────

  private blockedAppsPath(): string {
    return join(this.dir, 'blockedApps.json')
  }

  getBlockedApps(): string[] {
    if (this.blockedAppsCache) return [...this.blockedAppsCache]
    try {
      if (!existsSync(this.blockedAppsPath())) {
        this.blockedAppsCache = [...DEFAULT_BLOCKED_APPS]
        return [...DEFAULT_BLOCKED_APPS]
      }
      const raw = JSON.parse(readFileSync(this.blockedAppsPath(), 'utf-8')) as { apps?: unknown }
      const apps = Array.isArray(raw.apps)
        ? raw.apps.filter((a): a is string => typeof a === 'string')
        : [...DEFAULT_BLOCKED_APPS]
      this.blockedAppsCache = apps
      return [...apps]
    } catch {
      this.blockedAppsCache = [...DEFAULT_BLOCKED_APPS]
      return [...DEFAULT_BLOCKED_APPS]
    }
  }

  setBlockedApps(apps: string[]): void {
    try {
      writeFileSync(this.blockedAppsPath(), JSON.stringify({ apps }))
    } catch (e) {
      // 批 7b 空 catch 清账（原注释：* 持久化失败不影响本次会话）
      log.debug('clipboard-history-service', '* 持久化失败不影响本次会话', e)
    }
    this.blockedAppsCache = [...apps]
  }

  /**
   * macOS：获取前台应用名（AppleScript）；非 macOS 返回 null。
   * execFile 异步执行（不经 shell 也不阻塞主进程事件循环），2s 超时兜底。
   */
  private getFrontmostAppName(): Promise<string | null> {
    if (process.platform !== 'darwin') return Promise.resolve(null)
    return new Promise((resolve) => {
      execFile(
        'osascript',
        [
          '-e',
          'tell application "System Events" to get name of first application process whose frontmost is true'
        ],
        { timeout: 2000 },
        (error, stdout) => {
          if (error) {
            resolve(null)
            return
          }
          const name = String(stdout).trim()
          resolve(name || null)
        }
      )
    })
  }

  private isAppBlocked(appName: string): boolean {
    const blocked = this.getBlockedApps()
    return blocked.some((b) => appName.toLowerCase().includes(b.toLowerCase()))
  }

  private enabledPath(): string {
    return join(this.dir, 'enabled.json')
  }

  private readEnabled(): boolean {
    try {
      if (!existsSync(this.enabledPath())) return true
      const raw = JSON.parse(readFileSync(this.enabledPath(), 'utf-8')) as { enabled?: unknown }
      return raw.enabled !== false
    } catch {
      return true
    }
  }

  /** WP2-02：系统捕获期间暂停入账（默认 4s，覆盖模拟复制 + 还原窗口） */
  suppressHistory(ms = 4000): void {
    this.suppressUntil = Math.max(this.suppressUntil, Date.now() + ms)
  }

  /** 捕获/还原结束后把当前剪贴板记为已见，不产生历史条目 */
  resyncFingerprints(): void {
    const files = this.readFilesFromClipboard()
    this.lastFilesFingerprint = files ? this.fingerprintFiles(files) : ''
    this.lastTextFingerprint = this.fingerprintText(clipboard.readText())
    this.suppressUntil = 0
  }

  list(): ClipboardHistoryItem[] {
    // 置顶在前，其余按时间倒序
    return [...this.items].sort((a, b) => {
      if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1
      return b.createdAt - a.createdAt
    })
  }

  /**
   * B53-3a：主进程侧搜索（胶囊根搜索用）——按 query 过滤 + limit 截断 + 最小
   * 投影（text 截 60 字符、files 只带 firstPath）。此前渲染端每击键 clipHist.list()
   * 全量拉 200 条含全文（单条上限 512KB）。匹配口径与旧渲染端过滤一致：
   * text/link → 文本包含或 keywords；files → 任一路径包含或 keywords；image 无文本不命中。
   * 返回保持 list() 的置顶/时间倒序。
   */
  search(
    query: string,
    limit = 3
  ): Array<{
    id: string
    kind: ClipboardItemKind
    text?: string
    firstPath?: string
    keywords?: string[]
  }> {
    const q = query.toLowerCase()
    if (!q) return []
    const out: Array<{
      id: string
      kind: ClipboardItemKind
      text?: string
      firstPath?: string
      keywords?: string[]
    }> = []
    for (const item of this.list()) {
      const keywordHit = item.keywords?.some((k) => k.toLowerCase().includes(q)) ?? false
      if (item.kind === 'text' || item.kind === 'link') {
        if (!(item.text?.toLowerCase().includes(q) || keywordHit)) continue
      } else if (item.kind === 'files') {
        if (!(item.paths?.some((p) => p.toLowerCase().includes(q)) || keywordHit)) continue
      } else {
        continue // image：无文本可匹配
      }
      const row: {
        id: string
        kind: ClipboardItemKind
        text?: string
        firstPath?: string
        keywords?: string[]
      } = { id: item.id, kind: item.kind }
      if (item.text !== undefined) row.text = item.text.slice(0, 60)
      const first = item.paths?.[0]
      if (first !== undefined) row.firstPath = first
      if (item.keywords !== undefined) row.keywords = item.keywords
      out.push(row)
      if (out.length >= limit) break
    }
    return out
  }

  togglePin(id: string): boolean {
    const item = this.items.find((i) => i.id === id)
    if (!item) return false
    item.pinned = !item.pinned
    this.persist()
    return true
  }

  /** P0-3：给条目写备注关键词（胶囊搜索据此命中）；空数组 = 清除 */
  setKeywords(id: string, keywords: string[]): boolean {
    const item = this.items.find((i) => i.id === id)
    if (!item) return false
    const cleaned = keywords.map((k) => k.trim()).filter(Boolean)
    if (cleaned.length) item.keywords = cleaned
    else delete item.keywords
    this.persist()
    return true
  }

  /** 把指定历史条目写回系统剪贴板 */
  /** P-3：置顶条目最小投影（空态建议专用）——主进程先 filter+截断，
   *  不把含解密全文的整份历史拉过 IPC（B53-3a 同口径） */
  listPinned(limit = 3): Array<{ id: string; kind: ClipboardItemKind; title: string }> {
    return this.items
      .filter((i) => i.pinned === true)
      .slice(0, limit)
      .map((i) => ({
        id: i.id,
        kind: i.kind,
        title:
          i.kind === 'files'
            ? (i.paths?.[0]?.split(/[\\/]/).pop() ?? '文件')
            : (i.text ?? '').slice(0, 60)
      }))
  }

  /** 把指定历史条目写回系统剪贴板 */
  copy(id: string): boolean {
    const item = this.items.find((i) => i.id === id)
    if (!item) return false
    if ((item.kind === 'text' || item.kind === 'link') && item.text !== undefined) {
      // P-3 Paste-as：存过富文本 flavor 就原样写回（text/html/rtf 三 flavor 并写），
      // 旧条目与纯文本自动退化为 writeText
      if (item.html || item.rtf) {
        clipboard.write({
          text: item.text,
          ...(item.html ? { html: item.html } : {}),
          ...(item.rtf ? { rtf: item.rtf } : {})
        })
      } else {
        clipboard.writeText(item.text)
      }
      this.lastTextFingerprint = this.fingerprintText(item.text)
    } else if (item.kind === 'files' && item.paths?.length) {
      this.writeFilesToClipboard(item.paths)
      this.lastFilesFingerprint = this.fingerprintFiles(item.paths)
    } else if (item.kind === 'image' && item.filePath && existsSync(item.filePath)) {
      const img = nativeImage.createFromPath(item.filePath)
      if (!img.isEmpty()) {
        clipboard.writeImage(img)
        this.lastImageFingerprint = this.fingerprintImage(img)
      }
    }
    return true
  }

  /**
   * 让轮询把这次写入视为「无变化」——扩展内容不应混进用户剪贴板历史。
   */
  noteExternalTextWrite(text: string): void {
    this.lastTextFingerprint = this.fingerprintText(text)
  }

  remove(id: string): boolean {
    const idx = this.items.findIndex((i) => i.id === id)
    if (idx === -1) return false
    const item = this.items.splice(idx, 1)[0]! // idx!==-1 已守卫，必然移除到元素
    if (item.kind === 'image' && item.filePath && existsSync(item.filePath)) {
      try {
        unlinkSync(item.filePath)
      } catch (e) {
        // 批 7b 空 catch 清账（原注释：* noop）
        log.debug('clipboard-history-service', '* noop', e)
      }
    }
    this.persist()
    return true
  }

  clear(): void {
    for (const item of this.items) {
      if (item.kind === 'image' && item.filePath && existsSync(item.filePath)) {
        try {
          unlinkSync(item.filePath)
        } catch (e) {
          // 批 7b 空 catch 清账（原注释：* noop）
          log.debug('clipboard-history-service', '* noop', e)
        }
      }
    }
    this.items = []
    this.persist()
  }

  // ───── 剪贴板写入（文件条目还原）─────

  private writeFilesToClipboard(paths: string[]): void {
    if (process.platform === 'darwin') {
      const xml = plist.build(paths)
      clipboard.writeBuffer('NSFilenamesPboardType', Buffer.from(xml, 'utf-8'))
    } else if (process.platform === 'win32') {
      // Windows 单文件：CF_HDROP 完整多文件写入需要原生模块，这里尽力还原首个
      clipboard.writeBuffer('FileNameW', Buffer.from(`${paths[0]}\0`, 'utf-16le'))
    } else {
      // 其他平台退化为文本路径列表
      clipboard.writeText(paths.join('\n'))
    }
  }

  /** P-3 Paste-as：读取富文本 flavor（text/html、text/rtf；超过单条文本上限的放弃） */
  private readRichFlavors(): { html?: string; rtf?: string } {
    try {
      const formats = clipboard.availableFormats()
      const out: { html?: string; rtf?: string } = {}
      if (formats.includes('text/html')) {
        const html = clipboard.readHTML()
        if (html && html.length <= MAX_TEXT_CHARS) out.html = html
      }
      if (formats.includes('text/rtf')) {
        const rtf = clipboard.readRTF()
        if (rtf && rtf.length <= MAX_TEXT_CHARS) out.rtf = rtf
      }
      return out
    } catch (e) {
      // 富文本 flavor 读取失败按纯文本入账
      log.debug('clipboard-history-service', '* 富文本 flavor 读取失败，按纯文本入账', e)
      return {}
    }
  }

  /** 读取系统剪贴板里的文件列表；无文件时返回 null */
  private readFilesFromClipboard(): string[] | null {
    try {
      if (process.platform === 'darwin') {
        const formats = clipboard.availableFormats()
        if (!formats.includes('NSFilenamesPboardType')) return null
        const raw = clipboard.read('NSFilenamesPboardType')
        if (!raw) return null
        const parsed = plist.parse(raw)
        if (!Array.isArray(parsed)) return null
        const paths = parsed.filter((p): p is string => typeof p === 'string')
        return paths.length > 0 ? paths : null
      }
      if (process.platform === 'win32') {
        const formats = clipboard.availableFormats()
        if (!formats.includes('FileNameW')) return null
        const raw = clipboard.read('FileNameW')
        if (!raw) return null
        const path = raw.replace(/\0/g, '').trim()
        return path ? [path] : null
      }
    } catch (e) {
      // 批 7b 空 catch 清账（原注释：* 读取失败按无文件处理）
      log.debug('clipboard-history-service', '* 读取失败按无文件处理', e)
    }
    return null
  }

  // ───── 持久化（index.json 原子写；图片文件本就在同目录）─────

  private indexPath(): string {
    return join(this.dir, 'index.json')
  }

  private loadPersisted(): void {
    if (!existsSync(this.indexPath())) return
    try {
      const raw = JSON.parse(readFileSync(this.indexPath(), 'utf-8')) as unknown
      if (!Array.isArray(raw)) return
      const cutoff = Date.now() - RETENTION_MS
      const valid = (i: ClipboardHistoryItem): boolean => {
        if (!i || typeof i.id !== 'string' || typeof i.createdAt !== 'number') return false
        // 置顶条目不受保留期约束
        if (!i.pinned && i.createdAt < cutoff) return false
        if (i.kind === 'text' || i.kind === 'link') return typeof i.text === 'string'
        if (i.kind === 'files') return Array.isArray(i.paths) && i.paths.length > 0
        return i.kind === 'image' && typeof i.filePath === 'string' && existsSync(i.filePath)
      }
      this.items = (raw as ClipboardHistoryItem[])
        .filter(valid)
        .map((i) => {
          // 解密敏感字段（向后兼容：明文数据 decryptText 原样返回）
          if (i.text) i.text = decryptText(i.text)
          if (i.ocrText) i.ocrText = decryptText(i.ocrText)
          // P-3 Paste-as：富文本 flavor 与 text 同密级
          if (i.html) i.html = decryptText(i.html)
          if (i.rtf) i.rtf = decryptText(i.rtf)
          return i
        })
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, MAX_ITEMS)
      // 淘汰未被引用的孤儿图片文件
      this.cleanOrphanImages()
    } catch (error) {
      console.warn('[Clipboard] 历史索引读取失败，按空历史启动:', (error as Error).message)
      this.items = []
    }
  }

  /** 目录里未被当前条目引用的 PNG 清掉（保留期淘汰 / 崩溃残留） */
  private cleanOrphanImages(): void {
    const referenced = new Set(this.items.map((i) => i.filePath).filter(Boolean) as string[])
    try {
      for (const name of readdirSync(this.dir)) {
        if (!name.endsWith('.png')) continue
        const filePath = join(this.dir, name)
        if (!referenced.has(filePath)) {
          try {
            unlinkSync(filePath)
          } catch (e) {
            // 批 7b 空 catch 清账（原注释：* noop）
            log.debug('clipboard-history-service', '* noop', e)
          }
        }
      }
    } catch (e) {
      // 批 7b 空 catch 清账（原注释：* noop）
      log.debug('clipboard-history-service', '* noop', e)
    }
  }

  private persist(): void {
    try {
      const tmpFile = `${this.indexPath()}.tmp-${process.pid}`
      // 加密敏感字段后写入（内存中的 items 保持明文，仅持久化时加密）
      const encrypted = this.items.map((i) => ({
        ...i,
        text: i.text ? encryptText(i.text) : i.text,
        ocrText: i.ocrText ? encryptText(i.ocrText) : i.ocrText,
        html: i.html ? encryptText(i.html) : i.html,
        rtf: i.rtf ? encryptText(i.rtf) : i.rtf
      }))
      writeFileSync(tmpFile, JSON.stringify(encrypted))
      // 直接 rename 覆盖（Windows/POSIX 的 rename 都替换既有目标）：先 rm 再 rename
      // 中间崩溃/断电会留下「索引不存在」的窗口，历史全丢
      try {
        renameSync(tmpFile, this.indexPath())
      } catch {
        // 少数文件系统（或目标被杀毒软件短暂占用）不允许覆盖，退回删除后重试
        rmSync(this.indexPath(), { force: true })
        renameSync(tmpFile, this.indexPath())
      }
    } catch (e) {
      // 批 7b 空 catch 清账（原注释：* 持久化失败不阻塞内存中的历史）
      log.debug('clipboard-history-service', '* 持久化失败不阻塞内存中的历史', e)
    }
  }

  /**
   * 高频路径（每次复制）用合并写：persist 是「全条目重加密 + 重序列化 + 同步写盘」，
   * 历史里进过大文本后每次 ⌘C 都是主进程一次几十到几百 ms 的停顿。300ms 尾随防抖
   * 把复制风暴合并成一次写；CRUD 等低频操作仍走立即 persist。
   */
  private schedulePersist(): void {
    if (this.persistTimer) return
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null
      this.persist()
    }, 300)
  }

  private async poll(): Promise<void> {
    if (this.pollBusy) return
    // 系统级划词会短暂改写剪贴板；这段时间轮询直接跳过，避免把选区写进历史
    if (Date.now() < this.suppressUntil) return
    this.pollBusy = true
    try {
      // B53-2 重排：指纹先行——内容没变就 return，**不 spawn** 前台应用查询
      // （osascript 子进程此前每秒一次 ≈ 8.6 万次/天；只在即将入账时才需要
      // frontApp 做屏蔽判断 + 来源应用）
      // 1) 文件（复制文件时通常也带文本格式，须先于文本检测）
      const files = this.readFilesFromClipboard()
      if (files) {
        const fingerprint = this.fingerprintFiles(files)
        if (fingerprint === this.lastFilesFingerprint) return
        const frontApp = await this.getFrontmostAppName()
        // P1-6：敏感应用屏蔽——不入历史；指纹记为已见，同内容后续轮询同样
        // 不再查前台应用（与「同内容重复复制不重复入账」的既有语义一致）
        if (frontApp && this.isAppBlocked(frontApp)) {
          this.lastFilesFingerprint = fingerprint
          return
        }
        this.lastFilesFingerprint = fingerprint
        this.push({ kind: 'files', paths: files, sourceApp: frontApp ?? undefined })
        return
      }
      // 2) 文本（http(s) URL 记为 link）
      const text = clipboard.readText()
      if (text) {
        const fingerprint = this.fingerprintText(text)
        if (fingerprint === this.lastTextFingerprint) return
        // P-3 Paste-as：网页/Office/Notes 复制时常带富文本 flavor，一并入账。
        // 必须在前台应用的 await **之前**读：readText 与 readHTML/RTF 隔着
        // osascript（50-150ms）的话，两次不同复制会拼成 text/html 错配条目
        const rich = this.readRichFlavors()
        const frontApp = await this.getFrontmostAppName()
        if (frontApp && this.isAppBlocked(frontApp)) {
          this.lastTextFingerprint = fingerprint
          return
        }
        this.lastTextFingerprint = fingerprint
        this.push({
          kind: URL_RE.test(text.trim()) ? 'link' : 'text',
          text,
          ...(rich.html ? { html: rich.html } : {}),
          ...(rich.rtf ? { rtf: rich.rtf } : {}),
          sourceApp: frontApp ?? undefined
        })
        return
      }
      // 3) 图片——B41-1：formats 签名变了立即重读；没变则按 IMAGE_RECHECK_MS 节流
      const formats = clipboard.availableFormats()
      if (!formats.some((f) => f.startsWith('image'))) {
        this.lastImageFormatsKey = ''
        return
      }
      const formatsKey = formats.join(',')
      if (
        formatsKey === this.lastImageFormatsKey &&
        Date.now() - this.lastImageReadAt < IMAGE_RECHECK_MS
      ) {
        return
      }
      this.lastImageReadAt = Date.now()
      this.lastImageFormatsKey = formatsKey
      const img = clipboard.readImage()
      if (img.isEmpty()) return
      const fingerprint = this.fingerprintImage(img)
      if (fingerprint === this.lastImageFingerprint) return
      const frontApp = await this.getFrontmostAppName()
      if (frontApp && this.isAppBlocked(frontApp)) {
        this.lastImageFingerprint = fingerprint
        return
      }
      this.lastImageFingerprint = fingerprint
      const size = img.getSize()
      const filePath = this.saveImage(img)
      if (filePath) {
        const item: ClipboardHistoryItem = {
          id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
          kind: 'image',
          filePath,
          width: size.width,
          height: size.height,
          createdAt: Date.now(),
          sourceApp: frontApp ?? undefined,
          ocrStatus: 'pending'
        }
        this.pushItem(item)
        // P1-6：异步 OCR（不阻塞轮询）
        void this.runOCR(item.id, filePath)
      }
    } catch (e) {
      // 批 7b 空 catch 清账（原注释：* 剪贴板读取失败（权限等）下一轮重试）
      log.debug('clipboard-history-service', '* 剪贴板读取失败（权限等）下一轮重试', e)
    } finally {
      this.pollBusy = false
    }
  }

  private push(part: Omit<ClipboardHistoryItem, 'id' | 'createdAt'>): void {
    this.pushItem({
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: Date.now(),
      ...part
    })
  }

  /** 接受完整条目（图片 OCR 标记等场景） */
  private pushItem(item: ClipboardHistoryItem): void {
    // 单条文本上限：贴 base64/日志的几 MB 文本一旦入历史，此后每次复制的
    // persist 都要对它全量重加密。超限不入历史（系统剪贴板本身仍持有原文）
    if (
      (item.kind === 'text' || item.kind === 'link') &&
      (item.text?.length ?? 0) > MAX_TEXT_CHARS
    ) {
      return
    }
    // 同内容已存在则移除旧条目（提到最前，Raycast 行为）；图片已由指纹层去重
    const existing =
      item.kind === 'text' || item.kind === 'link'
        ? this.items.findIndex((i) => i.text === item.text)
        : item.kind === 'files'
          ? this.items.findIndex(
              (i) =>
                this.fingerprintFiles(i.paths ?? []) === this.fingerprintFiles(item.paths ?? [])
            )
          : -1
    if (existing !== -1 && this.items[existing]?.pinned) {
      // 置顶条目保留原位（不重复提升），仅在原条目非置顶时去重
      return
    }
    if (existing !== -1) {
      this.items.splice(existing, 1)
    }
    this.items.unshift(item)
    this.trim()
    this.schedulePersist()
  }

  // ───── P1-6：OCR 文字识别 ─────

  /** 对图片条目异步执行 OCR，结果写入条目并持久化；处理期间新条目进队列，不静默丢弃 */
  private async runOCR(itemId: string, filePath: string): Promise<void> {
    this.ocrQueue.push({ id: itemId, filePath })
    if (this.ocrProcessing) return
    this.ocrProcessing = true
    try {
      while (this.ocrQueue.length > 0) {
        const job = this.ocrQueue.shift()
        if (job) await this.runOcrJob(job.id, job.filePath)
      }
    } finally {
      this.ocrProcessing = false
    }
  }

  /** 单张图片 OCR：worker 在 finally 中销毁，识别失败也不会泄漏原生线程 */
  private async runOcrJob(itemId: string, filePath: string): Promise<void> {
    let worker: {
      recognize: (p: string) => Promise<{ data: { text?: string } }>
      terminate: () => Promise<unknown>
    } | null = null
    try {
      // 动态导入 tesseract.js（避免主进程启动时加载大依赖）
      const { createWorker } = await import('tesseract.js')
      worker = await createWorker('chi_sim+eng')
      const { data } = await worker.recognize(filePath)
      const text = (data.text ?? '').trim()
      const item = this.items.find((i) => i.id === itemId)
      if (item) {
        item.ocrText = text || undefined
        // 识别跑通但「图里没有字」是成功、不是失败（与 ScreenshotIndexService
        // 2026-09-25 的同一处修正对齐）：记 failed 会让历史里堆假失败，也让
        // 「failed 可重试」这类后续语义失去判据
        item.ocrStatus = 'done'
        this.schedulePersist()
      }
    } catch (err) {
      console.warn('[Clipboard] OCR 失败:', (err as Error).message)
      const item = this.items.find((i) => i.id === itemId)
      if (item) {
        item.ocrStatus = 'failed'
        this.schedulePersist()
      }
    } finally {
      if (worker) {
        try {
          await worker.terminate()
        } catch (e) {
          // 批 7b 空 catch 清账（原注释：* noop）
          log.debug('clipboard-history-service', '* noop', e)
        }
      }
    }
  }

  // ───── P1-6：依次粘贴（Paste Sequentially）─────

  /**
   * 从指定条目开始依次粘贴：复制当前条目 → 模拟 ⌘V → 移动到下一条。
   * 再次调用时继续下一条；调用 startPasteSequence 重置起点。
   */
  startPasteSequence(fromId: string): { ok: boolean; count?: number; error?: string } {
    const sorted = this.list()
    const idx = sorted.findIndex((i) => i.id === fromId)
    if (idx === -1) return { ok: false, error: '条目不存在' }
    this.pasteSeqIndex = idx
    return { ok: true, count: sorted.length - idx }
  }

  /** 粘贴序列中的下一条：复制到剪贴板并移动索引；按键注入由 IPC 层处理 */
  pasteNext(): { ok: boolean; hasMore: boolean; error?: string } {
    if (this.pasteSeqIndex < 0) return { ok: false, hasMore: false, error: '未开始依次粘贴' }
    const sorted = this.list()
    const item = sorted[this.pasteSeqIndex]
    if (!item) {
      this.pasteSeqIndex = -1
      return { ok: false, hasMore: false, error: '序列已结束' }
    }
    this.copy(item.id)
    this.pasteSeqIndex++
    const hasMore = this.pasteSeqIndex < sorted.length
    if (!hasMore) this.pasteSeqIndex = -1
    return { ok: true, hasMore }
  }

  private trim(): void {
    // 置顶条目不参与容量淘汰
    const unpinned = (): ClipboardHistoryItem[] => this.items.filter((i) => !i.pinned)
    while (unpinned().length > MAX_ITEMS) {
      const oldest = unpinned().pop()
      if (!oldest) break
      const idx = this.items.indexOf(oldest)
      this.items.splice(idx, 1)
      if (oldest.kind === 'image' && oldest.filePath && existsSync(oldest.filePath)) {
        try {
          unlinkSync(oldest.filePath)
        } catch (e) {
          // 批 7b 空 catch 清账（原注释：* noop）
          log.debug('clipboard-history-service', '* noop', e)
        }
      }
    }
    // 图片文件单独限额（置顶优先保留）；超限条目直接移除——
    // 只置 filePath=undefined 会留下无文件的 image 条目污染列表
    const imageItems = this.items.filter((i) => i.kind === 'image' && !i.pinned)
    const overflow = imageItems.slice(Math.max(0, MAX_IMAGE_FILES))
    for (const item of overflow) {
      if (item.filePath && existsSync(item.filePath)) {
        try {
          unlinkSync(item.filePath)
        } catch (e) {
          // 批 7b 空 catch 清账（原注释：* noop）
          log.debug('clipboard-history-service', '* noop', e)
        }
      }
      const idx = this.items.indexOf(item)
      if (idx >= 0) this.items.splice(idx, 1)
    }
  }

  private fingerprintText(text: string): string {
    if (!text) return ''
    return createHash('sha256').update(text, 'utf8').digest('hex')
  }

  private fingerprintFiles(paths: string[] | undefined): string {
    if (!paths || paths.length === 0) return ''
    return createHash('sha256').update(paths.join('\n'), 'utf8').digest('hex')
  }

  /** 廉价图片指纹：尺寸 + 8px 缩略图 dataURL（避免每秒 toPNG 大图） */
  private fingerprintImage(img: Electron.NativeImage): string {
    const size = img.getSize()
    let thumb = ''
    try {
      thumb = img.resize({ width: 8 }).toDataURL()
    } catch (e) {
      // 批 7b 空 catch 清账（原注释：* noop）
      log.debug('clipboard-history-service', '* noop', e)
    }
    return createHash('sha256').update(`${size.width}x${size.height}:${thumb}`).digest('hex')
  }

  private saveImage(img: Electron.NativeImage): string | null {
    try {
      const filePath = join(this.dir, `${Date.now().toString(36)}.png`)
      writeFileSync(filePath, img.toPNG())
      return filePath
    } catch {
      return null
    }
  }
}

export const clipboardHistory = new ClipboardHistoryService()
