import { describe, expect, it } from 'vitest'
import {
  AI_ACTION_MAX_INPUT,
  AI_ACTIONS,
  availableActionsForContext,
  buildAIActionPrompt,
  contextLabel,
  contextPreview,
  hasUsableContent,
  type AIContext,
  type AICustomAction
} from '../aiActions'

function custom(overrides: Partial<AICustomAction> = {}): AICustomAction {
  return {
    id: 'custom-mail',
    label: '写成客户邮件',
    hint: '语气正式',
    icon: 'mail-line',
    contexts: ['text'],
    prompt: '把这段内容写成给客户的邮件，语气正式：{{selection}}',
    output: 'preview',
    ...overrides
  }
}

/**
 * Quick Actions 的核心安全口径：只发当前上下文、超长截断、动作按类型过滤。
 * 这些判断同时被渲染端（显示）与主进程（真实请求）使用，必须同一份。
 */
describe('buildAIActionPrompt', () => {
  it('把动作指令和上下文拼在一起，并报告发送字符数', () => {
    const result = buildAIActionPrompt('explain', { kind: 'text', text: 'HTTP 是超文本传输协议' })
    expect(result.ok).toBe(true)
    expect(result.prompt).toContain('解释以下内容')
    expect(result.prompt).toContain('HTTP 是超文本传输协议')
    expect(result.chars).toBe(result.prompt.length)
    expect(result.chars).toBeGreaterThan('HTTP 是超文本传输协议'.length)
    expect(result.truncated).toBe(false)
  })

  it('超过上限截断并明确告诉模型', () => {
    const long = '啊'.repeat(AI_ACTION_MAX_INPUT + 50)
    const result = buildAIActionPrompt('summarize', { kind: 'text', text: long })
    expect(result.ok).toBe(true)
    expect(result.truncated).toBe(true)
    expect(result.prompt).toContain('…（已截断）')
    expect(result.chars).toBe(result.prompt.length)
    expect(result.chars).toBeLessThan(AI_ACTION_MAX_INPUT + 200)
  })

  it('未知动作、空上下文、动作不适用都返回可读错误', () => {
    expect(buildAIActionPrompt('nope', { kind: 'text', text: 'x' }).ok).toBe(false)
    expect(buildAIActionPrompt('explain', null).ok).toBe(false)
    expect(buildAIActionPrompt('rewrite', { kind: 'image', path: '/tmp/a.png' }).ok).toBe(false)
  })

  it('笔记有选区时只发送选区，不发送整篇', () => {
    const context: AIContext = {
      kind: 'note',
      noteId: 'n1',
      title: '周报',
      text: '整篇正文',
      selection: '只改这一段'
    }
    const result = buildAIActionPrompt('polish', context)
    expect(result.prompt).toContain('只改这一段')
    expect(result.prompt).not.toContain('整篇正文')
    expect(result.prompt).toContain('选中片段')
  })

  it('剪贴板图片只发 OCR 文本，不发路径', () => {
    const result = buildAIActionPrompt('summarize', {
      kind: 'clipboard',
      id: 'c1',
      contentType: 'image',
      imagePath: '/Users/x/secret.png',
      ocrText: '截图里的文字'
    })
    expect(result.prompt).toContain('截图里的文字')
    expect(result.prompt).not.toContain('/Users/x/secret.png')
  })
})

describe('availableActionsForContext', () => {
  it('空内容不给出任何动作，避免按了必失败', () => {
    expect(availableActionsForContext({ kind: 'text', text: '   ' })).toEqual([])
    expect(hasUsableContent(null)).toBe(false)
  })

  it('剪贴板文本不出现“分析文件”，剪贴板文件才出现', () => {
    const textActions = availableActionsForContext({
      kind: 'clipboard',
      id: 'c1',
      contentType: 'text',
      text: 'hello'
    })
    expect(textActions.some((a) => a.id === 'file-analyze')).toBe(false)

    const fileActions = availableActionsForContext({
      kind: 'clipboard',
      id: 'c2',
      contentType: 'file',
      paths: ['/tmp/a.pdf']
    })
    expect(fileActions.some((a) => a.id === 'file-analyze')).toBe(true)
  })

  it('图片没有 OCR 文本时不给出 AI 动作，但仍可打开/定位/复制路径', () => {
    const actions = availableActionsForContext({ kind: 'image', path: '/tmp/a.png' })
    expect(actions.filter((a) => a.kind !== 'system')).toEqual([])
    expect(actions.map((a) => a.id)).toEqual(['system-open', 'system-reveal', 'system-copy-path'])
  })

  it('动作目录 id 唯一', () => {
    const ids = AI_ACTIONS.map((a) => a.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toHaveLength(10)
  })
})

describe('自定义 AI 动作', () => {
  it('按场景过滤，停用的动作不出现', () => {
    const textActions = availableActionsForContext({ kind: 'text', text: 'hi' }, [custom()])
    expect(textActions.some((a) => a.id === 'custom-mail')).toBe(true)

    const fileActions = availableActionsForContext({ kind: 'file', paths: ['/tmp/a.txt'] }, [
      custom()
    ])
    expect(fileActions.some((a) => a.id === 'custom-mail')).toBe(false)

    const disabled = availableActionsForContext({ kind: 'text', text: 'hi' }, [
      custom({ enabled: false })
    ])
    expect(disabled.some((a) => a.id === 'custom-mail')).toBe(false)
  })

  it('替换 {{selection}}/{{app}}，不再重复追加正文', () => {
    const result = buildAIActionPrompt(
      'custom-mail',
      { kind: 'text', text: '报价 3 万', app: 'Word' },
      [custom({ prompt: '写成客户邮件，来自 {{app}}：{{selection}}' })]
    )
    expect(result.ok).toBe(true)
    expect(result.prompt).toContain('来自 Word：报价 3 万')
    expect(result.prompt.match(/报价 3 万/g)).toHaveLength(1)
    expect(result.prompt).not.toContain('【选中文本')
  })

  it('只写 {{date}} 时仍把上下文附在末尾', () => {
    const result = buildAIActionPrompt('custom-mail', { kind: 'text', text: '正文' }, [
      custom({ prompt: '今天是 {{date}}，请处理以下内容。' })
    ])
    expect(result.ok).toBe(true)
    expect(result.prompt).toContain('【选中文本】')
    expect(result.prompt).toContain('正文')
  })

  it('文件变量只填文件名，不把整段路径塞进模板', () => {
    const result = buildAIActionPrompt(
      'custom-file',
      { kind: 'file', paths: ['/tmp/report.pdf'], names: ['report.pdf'] },
      [custom({ id: 'custom-file', contexts: ['file'], prompt: '总结 {{file.name}}' })]
    )
    expect(result.ok).toBe(true)
    expect(result.prompt).toContain('总结 report.pdf')
    expect(result.prompt).not.toContain('/tmp/report.pdf')
  })
})

describe('contextLabel / contextPreview', () => {
  it('摘要不泄露正文，只显示类型与来源', () => {
    expect(contextLabel({ kind: 'text', text: '机密', app: 'Safari' })).toBe('选中文本 · Safari')
    expect(contextLabel({ kind: 'clipboard', id: 'c', contentType: 'text', text: '机密' })).toBe(
      '剪贴板 · 文本'
    )
  })

  it('预览压成一行并限制长度', () => {
    const preview = contextPreview({ kind: 'text', text: `第一行\n${'啊'.repeat(200)}` })
    expect(preview).not.toContain('\n')
    expect(preview.length).toBeLessThanOrEqual(81)
  })
})
