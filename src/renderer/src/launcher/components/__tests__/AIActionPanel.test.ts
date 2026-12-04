// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { AIStreamChunk } from '@shared/ai'
import AIActionPanel from '../AIActionPanel.vue'

const writeText = vi.fn().mockResolvedValue(undefined)
const chat = vi.fn()

function firstChatMessages(): Array<{ role: string; content: string }> {
  const call = chat.mock.calls[0] as unknown as [string, Array<{ role: string; content: string }>]
  return call[1]
}
const stop = vi.fn().mockResolvedValue(true)
const getConfig = vi.fn()
let streamListener: ((payload: { sessionId: string } & AIStreamChunk) => void) | null = null

function installApi(): void {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText }
  })
  ;(window as unknown as { api: unknown }).api = {
    ai: {
      getConfig,
      chat,
      stop,
      onStreamChunk: (cb: (payload: { sessionId: string } & AIStreamChunk) => void) => {
        streamListener = cb
        return () => {
          streamListener = null
        }
      },
      isConfigured: vi.fn().mockResolvedValue(true)
    },
    notes: { create: vi.fn().mockResolvedValue({ id: 'n1' }) },
    reminders: { create: vi.fn().mockResolvedValue({ id: 'r1' }) },
    launcher: {
      openModule: vi.fn(),
      contextActionsList: vi.fn().mockResolvedValue([]),
      contextActionsAuthorize: vi.fn().mockResolvedValue({ ok: true })
    }
  }
}

afterEach(() => {
  vi.clearAllMocks()
  streamListener = null
})

describe('AIActionPanel', () => {
  it('展示上下文可用动作，走流式聊天通道，完成后可复制', async () => {
    installApi()
    getConfig.mockResolvedValue({
      model: 'local-model',
      baseUrl: 'http://127.0.0.1:11434/v1',
      systemPrompt: '你是助手'
    })
    chat.mockResolvedValue({ ok: true, text: '**一句话结论**\n\n- 要点一' })

    const wrapper = mount(AIActionPanel, {
      props: { visible: true, context: { kind: 'text', text: '一段选中文本' } }
    })
    await flushPromises()

    expect(wrapper.findAll('.ai-action-item').length).toBeGreaterThan(0)
    await wrapper.find('.ai-action-item').trigger('mousedown')
    await flushPromises()

    expect(chat).toHaveBeenCalledTimes(1)
    const [sid, messages] = chat.mock.calls[0] as [string, Array<{ role: string; content: string }>]
    expect(sid).toMatch(/^ai-action-/)
    expect(messages[0]?.content).toContain('你是助手')
    expect(messages[1]?.content).toContain('一段选中文本')
    expect(wrapper.find('.ai-action-result-scroll').text()).toContain('一句话结论')

    await wrapper.find('.ai-action-btn.primary').trigger('mousedown')
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith('**一句话结论**\n\n- 要点一')

    await wrapper.find('.ai-action-reminder').trigger('mousedown')
    await flushPromises()
    expect(
      (window as unknown as { api: { reminders: { create: ReturnType<typeof vi.fn> } } }).api
        .reminders.create
    ).toHaveBeenCalledWith({ title: '一句话结论', notes: '**一句话结论**\n\n- 要点一' })
    wrapper.unmount()
  })

  it('流式增量实时显示；停止后保留已生成部分并通知主进程', async () => {
    installApi()
    getConfig.mockResolvedValue({ model: 'm', baseUrl: 'http://127.0.0.1:11434/v1' })
    let resolveChat: (value: { ok: boolean; text?: string; error?: string }) => void = () => {}
    chat.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveChat = resolve
        })
    )

    const wrapper = mount(AIActionPanel, {
      props: { visible: true, context: { kind: 'text', text: '一段文本' } }
    })
    await flushPromises()
    await wrapper.find('.ai-action-item').trigger('mousedown')
    await flushPromises()

    const sid = chat.mock.calls[0]?.[0] as string
    expect(streamListener).not.toBeNull()
    streamListener?.({ sessionId: sid, delta: '已生成的', done: false })
    await flushPromises()
    expect(wrapper.find('.ai-action-result-scroll').text()).toContain('已生成的')

    await wrapper.find('.ai-action-btn.ghost').trigger('mousedown')
    await flushPromises()
    expect(stop).toHaveBeenCalledWith(sid)
    expect(wrapper.find('.ai-action-notice').text()).toContain('已停止生成')

    resolveChat({ ok: false, error: '已停止' })
    await flushPromises()
    expect(wrapper.find('.ai-action-result-scroll').text()).toContain('已生成的')
    wrapper.unmount()
  })

  it('执行失败显示错误与重试，不把错误当结果', async () => {
    installApi()
    getConfig.mockResolvedValue({ model: 'm', baseUrl: 'http://127.0.0.1:11434/v1' })
    chat.mockResolvedValue({ ok: false, text: '', error: 'AI 未配置完整' })

    const wrapper = mount(AIActionPanel, {
      props: { visible: true, context: { kind: 'text', text: 'x' } }
    })
    await flushPromises()
    await wrapper.find('.ai-action-item').trigger('mousedown')
    await flushPromises()

    expect(wrapper.find('.ai-action-error-text').text()).toContain('AI 未配置完整')
    expect(wrapper.find('.ai-action-result-scroll').exists()).toBe(false)
    wrapper.unmount()
  })

  it('WP2-01：动作按组展示，搜索过滤后键盘序号跟随过滤结果', async () => {
    installApi()
    getConfig.mockResolvedValue({ model: 'm', baseUrl: 'http://127.0.0.1:11434/v1' })
    chat.mockResolvedValue({ ok: true, text: '译文' })

    const wrapper = mount(AIActionPanel, {
      props: { visible: true, context: { kind: 'text', text: 'hello world' } }
    })
    await flushPromises()

    const total = wrapper.findAll('.ai-action-item').length
    expect(wrapper.findAll('.ai-action-group').length).toBeGreaterThan(1)
    expect(wrapper.find('.ai-action-group').text()).toBe('理解')

    await wrapper.find('.ai-action-filter').setValue('翻译')
    const filtered = wrapper.findAll('.ai-action-item')
    expect(filtered.length).toBe(1)
    expect(filtered[0]?.text()).toContain('翻译')
    expect(wrapper.findAll('.ai-action-group').length).toBe(1)

    await wrapper.find('.ai-action-filter').setValue('')
    expect(wrapper.findAll('.ai-action-item').length).toBe(total)

    await wrapper.find('.ai-action-filter').setValue('翻译')
    await flushPromises()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    await flushPromises()
    expect(chat).toHaveBeenCalledTimes(1)
    expect(firstChatMessages()[1]?.content).toContain('翻译')
    wrapper.unmount()
  })

  it('WP2-03：插件动作先授权再执行，prompt 由宿主替换上下文', async () => {
    installApi()
    getConfig.mockResolvedValue({ model: 'm', baseUrl: 'http://127.0.0.1:11434/v1' })
    chat.mockResolvedValue({ ok: true, text: '插件结果' })
    const launcher = (
      window as unknown as {
        api: {
          launcher: {
            contextActionsList: ReturnType<typeof vi.fn>
            contextActionsAuthorize: ReturnType<typeof vi.fn>
          }
        }
      }
    ).api.launcher
    launcher.contextActionsList.mockResolvedValue([
      {
        id: 'summarize-issue',
        pluginId: 'issue-helper',
        pluginName: 'Issue Helper',
        title: '总结 Issue',
        contexts: ['text'],
        prompt: '总结这个 Issue：{{selection}}',
        output: 'preview'
      }
    ])

    const wrapper = mount(AIActionPanel, {
      props: { visible: true, context: { kind: 'text', text: '构建失败' } }
    })
    await flushPromises()

    expect(wrapper.findAll('.ai-action-group').map((group) => group.text())).toContain('插件')
    await wrapper.find('.ai-action-filter').setValue('总结 Issue')
    await flushPromises()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    await flushPromises()

    expect(launcher.contextActionsAuthorize).toHaveBeenCalledWith('issue-helper', 'summarize-issue')
    expect(chat).toHaveBeenCalledTimes(1)
    expect(firstChatMessages()[1]?.content).toContain('总结这个 Issue：构建失败')
    wrapper.unmount()
  })

  it('WP3：文件上下文先提取正文，预览显示来源，发送内容用提取结果', async () => {
    installApi()
    getConfig.mockResolvedValue({ model: 'm', baseUrl: 'http://127.0.0.1:11434/v1' })
    chat.mockResolvedValue({ ok: true, text: '读完了' })
    const ai = (window as unknown as { api: { ai: Record<string, unknown> } }).api.ai
    ai.extractContext = vi.fn().mockResolvedValue({
      kind: 'file',
      text: '这是文件里的真实正文',
      sources: [{ kind: 'file', label: 'a.md', detail: 'C:\\a.md' }],
      truncated: false,
      hasBody: true,
      originalChars: 10,
      maxChars: 3000
    })

    const wrapper = mount(AIActionPanel, {
      props: { visible: true, context: { kind: 'file', paths: ['C:\\a.md'], names: ['a.md'] } }
    })
    await flushPromises()

    expect(wrapper.find('.ai-action-sources').text()).toContain('a.md')
    expect(wrapper.find('.ai-action-content').text()).toContain('这是文件里的真实正文')

    await wrapper.find('.ai-action-filter').setValue('总结')
    await flushPromises()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    await flushPromises()

    expect(chat).toHaveBeenCalledTimes(1)
    expect(firstChatMessages()[1]?.content).toContain('这是文件里的真实正文')
    expect(wrapper.find('.ai-action-result-sources').text()).toContain('a.md')
    wrapper.unmount()
  })
})
