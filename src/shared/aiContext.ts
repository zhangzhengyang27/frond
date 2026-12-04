/**
 * Frond · 上下文内容提取契约（WP3-01）
 *
 * 渲染端只拿「已经读到什么」和来源，不自己读文件/抓网页；
 * 主进程负责体积、超时、SSRF 与二进制判定，失败也要返回可解释的 note。
 */
import type { AIContextKind } from './aiActions'

export interface AIContextSource {
  kind: 'text' | 'file' | 'url' | 'image' | 'clipboard' | 'note'
  /** 展示用短标签（文件名 / 网页标题 / 笔记名） */
  label: string
  /** 补充信息（绝对路径 / URL / 大小） */
  detail?: string
}

export interface ExtractedContext {
  kind: AIContextKind
  text: string
  sources: AIContextSource[]
  /** 是否因为字符上限被截断 */
  truncated: boolean
  /** 是否真的读到了正文；false 时 UI 必须显示“仅元数据” */
  hasBody: boolean
  /** 失败/降级原因（可展示给用户） */
  note?: string
  /** 实际字符数（截断前） */
  originalChars: number
  /** 本次提取使用的上限 */
  maxChars: number
}

export interface ExtractContextRequest {
  context: import('./aiActions').AIContext
  /** 默认 3000；调用方传更大值表示“发送全文” */
  maxChars?: number
}

export const DEFAULT_EXTRACT_MAX_CHARS = 3000
