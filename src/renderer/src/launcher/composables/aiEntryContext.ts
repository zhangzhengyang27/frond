/**
 * 把 ⌘K 结果条目转换成 AI 动作面板可消费的上下文。
 *
 * 纯函数，单独成文件：LauncherApp 只负责“打开哪个面板”，
 * 这里负责“这个条目到底代表文本、文件、链接还是剪贴板项”。
 */
import type { CommandEntry } from '@shared/commands'
import type { AIContext } from '@shared/aiActions'

export function aiContextForEntry(entry: CommandEntry): AIContext {
  const action = entry.action
  if (action.type === 'file' || action.type === 'app') {
    return { kind: 'file', paths: [action.path], names: [entry.title] }
  }
  if (action.type === 'clipboardItem') {
    return {
      kind: 'clipboard',
      id: action.id,
      contentType: 'text',
      text: entry.subtitle || entry.title
    }
  }
  if (action.type === 'snippetItem') {
    return { kind: 'text', text: entry.subtitle || entry.title }
  }
  if (action.type === 'openUrl' || action.type === 'quicklink') {
    return { kind: 'url', url: action.url, title: entry.title }
  }
  if (action.type === 'copyText') {
    return { kind: 'text', text: action.text }
  }
  return { kind: 'text', text: `${entry.title}。${entry.subtitle}`.trim() }
}
