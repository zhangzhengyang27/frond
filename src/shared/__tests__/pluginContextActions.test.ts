import { describe, expect, it } from 'vitest'
import {
  PLUGIN_MAX_CONTEXT_ACTIONS,
  sanitizePluginContextActions,
  type PluginContextActionDef
} from '../plugin-protocol'
import {
  AI_ACTION_MAX_INPUT,
  availableActionsForContext,
  buildAIActionPromptFor,
  pluginActionToDef
} from '../aiActions'

const action: PluginContextActionDef = {
  id: 'summarize-issue',
  pluginId: 'issue-helper',
  pluginName: 'Issue Helper',
  title: '总结 Issue',
  contexts: ['text', 'url'],
  prompt: '总结这个 Issue 的背景、阻塞和下一步：{{selection}}',
  output: 'preview'
}

describe('插件上下文动作', () => {
  it('清洗合法动作，非法项整条剔除，数量封顶', () => {
    const valid = {
      id: 'a',
      title: '总结',
      contexts: ['text', 'bogus'],
      prompt: '总结 {{selection}}'
    }
    const cleaned = sanitizePluginContextActions([
      valid,
      { ...valid },
      { ...valid, id: '' },
      { ...valid, id: 'b', title: '' },
      { ...valid, id: 'c', prompt: '' },
      { ...valid, id: 'd', contexts: [] }
    ])
    expect(cleaned).toHaveLength(1)
    expect(cleaned[0]).toMatchObject({ id: 'a', contexts: ['text'], output: 'preview' })
    expect(cleaned[0]?.prompt).toBe('总结 {{selection}}')
  })

  it(`最多保留 ${PLUGIN_MAX_CONTEXT_ACTIONS} 条`, () => {
    const many = Array.from({ length: PLUGIN_MAX_CONTEXT_ACTIONS + 5 }, (_, i) => ({
      id: `a${i}`,
      title: `动作 ${i}`,
      contexts: ['text'],
      prompt: 'x'
    }))
    expect(sanitizePluginContextActions(many)).toHaveLength(PLUGIN_MAX_CONTEXT_ACTIONS)
  })

  it('转换成宿主动作：id 带插件前缀、分组为 plugin', () => {
    const def = pluginActionToDef(action)
    expect(def.id).toBe('plugin:issue-helper:summarize-issue')
    expect(def.group).toBe('plugin')
    expect(def.source).toBe('plugin')
    expect(def.pluginActionId).toBe('summarize-issue')
    expect(def.hint).toContain('Issue Helper')
  })

  it('只按 contextTypes 过滤，不显示不适用的插件动作', () => {
    const text = availableActionsForContext({ kind: 'text', text: 'hi' }, [], [action])
    const file = availableActionsForContext(
      { kind: 'file', paths: ['C:\\a.txt'] },
      [],
      [action]
    )
    expect(text.some((item) => item.id === defId())).toBe(true)
    expect(file.some((item) => item.id === defId())).toBe(false)
  })

  it('模板里的 {{selection}} 被替换，字符数等于实际发送 prompt', () => {
    const def = pluginActionToDef(action)
    const built = buildAIActionPromptFor(def, { kind: 'text', text: '构建失败，卡在鉴权' })
    expect(built.ok).toBe(true)
    expect(built.prompt).toContain('构建失败，卡在鉴权')
    expect(built.prompt).not.toContain('{{selection}}')
    expect(built.chars).toBe(built.prompt.length)
    expect(built.chars).toBeGreaterThan('构建失败，卡在鉴权'.length)
    expect(built.truncated).toBe(false)
  })

  it('没有占位符时把正文附在末尾，超长截断并标记', () => {
    const def = pluginActionToDef({ ...action, prompt: '总结这段内容' })
    const long = 'a'.repeat(AI_ACTION_MAX_INPUT + 10)
    const built = buildAIActionPromptFor(def, { kind: 'text', text: long })
    expect(built.prompt).toContain('总结这段内容\n\n【上下文】')
    expect(built.truncated).toBe(true)
    expect(built.prompt).toContain('（已截断）')
  })

  it('URL 上下文仍明确标注未抓正文', () => {
    const def = pluginActionToDef(action)
    const built = buildAIActionPromptFor(def, { kind: 'url', url: 'https://example.com' })
    expect(built.prompt).toContain('未抓取正文')
  })
})

function defId(): string {
  return 'plugin:issue-helper:summarize-issue'
}
