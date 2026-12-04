import { describe, it, expect } from 'vitest'
import {
  AI_PROVIDERS,
  aiConfigUsable,
  aiModelsUrl,
  DEFAULT_AI_CONFIG,
  DEFAULT_AI_SYSTEM_PROMPT,
  findProvider,
  isLocalAiBaseUrl,
  modelsPathFor,
  parseModelList,
  providerModelEndpoint,
  trimAIChatMessages
} from '../ai'

/**
 * 模型端点与可用性判定（纯函数）。
 *
 * 产品只保留 DeepSeek 一套模型配置，但底层 URL 解析仍按 OpenAI 兼容端点
 * 处理；旧版本存下的 provider 字符串运行时要安全回退，不能报错。
 */

describe('aiModelsUrl', () => {
  it('/models 相对 baseUrl 解析，保住 /v1 前缀', () => {
    expect(aiModelsUrl('https://api.openai.com/v1', '/models')).toBe(
      'https://api.openai.com/v1/models'
    )
    expect(aiModelsUrl('https://api.openai.com/v1/', '/models')).toBe(
      'https://api.openai.com/v1/models'
    )
    expect(aiModelsUrl('https://openrouter.ai/api/v1', '/models')).toBe(
      'https://openrouter.ai/api/v1/models'
    )
  })

  it('../api/tags 能回退一层（Ollama 的清单不在 /v1 下）', () => {
    expect(aiModelsUrl('http://127.0.0.1:11434/v1', '../api/tags')).toBe(
      'http://127.0.0.1:11434/api/tags'
    )
  })

  it('缺省路径就是 /models；空或非法 baseUrl 返回 null', () => {
    expect(aiModelsUrl('http://127.0.0.1:1234/v1')).toBe('http://127.0.0.1:1234/v1/models')
    expect(aiModelsUrl('')).toBeNull()
    expect(aiModelsUrl('   ')).toBeNull()
    expect(aiModelsUrl('not a url')).toBeNull()
  })
})

describe('isLocalAiBaseUrl', () => {
  it('只有明文 http 且主机是本机/局域网字面量才算本地', () => {
    expect(isLocalAiBaseUrl('http://127.0.0.1:11434/v1')).toBe(true)
    expect(isLocalAiBaseUrl('http://localhost:11434/v1')).toBe(true)
    expect(isLocalAiBaseUrl('http://192.168.1.20:1234/v1')).toBe(true)
    expect(isLocalAiBaseUrl('http://10.0.0.5:8000/v1')).toBe(true)
    expect(isLocalAiBaseUrl('http://172.16.0.9:8000/v1')).toBe(true)
    expect(isLocalAiBaseUrl('https://127.0.0.1:11434/v1')).toBe(false) // https 不走这条免 key 判定
    expect(isLocalAiBaseUrl('http://8.8.8.8/v1')).toBe(false)
    expect(isLocalAiBaseUrl('http://172.15.0.9:8000/v1')).toBe(false) // 不在 RFC1918 段
    expect(isLocalAiBaseUrl('垃圾')).toBe(false)
  })
})

describe('aiConfigUsable', () => {
  it('本地端点免 key（BYOM 主场景），远程三件齐备才算齐', () => {
    expect(
      aiConfigUsable({ baseUrl: 'http://127.0.0.1:11434/v1', model: 'llama3.2', apiKey: '' })
    ).toBe(true)
    expect(
      aiConfigUsable({ baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', apiKey: '' })
    ).toBe(false)
    expect(
      aiConfigUsable({ baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', apiKey: 'sk-x' })
    ).toBe(true)
    expect(
      aiConfigUsable({ baseUrl: 'https://api.openai.com/v1', model: '', apiKey: 'sk-x' })
    ).toBe(false)
    expect(aiConfigUsable({})).toBe(false)
  })
})

describe('parseModelList', () => {
  it('OpenAI 形态 {data:[{id}]}', () => {
    expect(
      parseModelList({ data: [{ id: 'gpt-b' }, { id: 'gpt-a' }, { name: 'no-id-but-name' }] })
    ).toEqual(['gpt-a', 'gpt-b', 'no-id-but-name'])
  })

  it('Ollama 形态 {models:[{name}]} 与纯字符串数组', () => {
    expect(parseModelList({ models: [{ name: 'llama3.2' }, { model: 'qwen2.5' }] })).toEqual([
      'llama3.2',
      'qwen2.5'
    ])
    expect(parseModelList({ data: ['a', 'a', 'b'] })).toEqual(['a', 'b'])
  })

  it('认不出的形态给空数组，不猜', () => {
    expect(parseModelList(null)).toEqual([])
    expect(parseModelList('[]')).toEqual([])
    expect(parseModelList({ models: 'nope' })).toEqual([])
    expect(parseModelList({ data: [{}, null, { id: '  ' }] })).toEqual([])
  })

  it('去重 + 字典序（界面下拉直接可用，不用调用方再整理）', () => {
    expect(parseModelList({ data: [{ id: 'b' }, { id: 'b' }, { id: 'a' }] })).toEqual(['a', 'b'])
  })
})

describe('AI_PROVIDERS 目录', () => {
  it('只保留一个 DeepSeek 配置', () => {
    expect(AI_PROVIDERS).toHaveLength(1)
    expect(AI_PROVIDERS[0]?.id).toBe('deepseek')
    expect(AI_PROVIDERS[0]?.baseUrl).toBe('https://api.deepseek.com/v1')
    expect(AI_PROVIDERS[0]?.model).toBe('deepseek-flash')
    expect(providerModelEndpoint(AI_PROVIDERS[0]!)).toBeTruthy()
  })

  it('旧 provider 名安全回退：找不到就按默认 /models 处理', () => {
    expect(findProvider('deepseek')?.baseUrl).toBe('https://api.deepseek.com/v1')
    expect(findProvider('ollama')).toBeUndefined()
    expect(findProvider('没有这个')).toBeUndefined()
    expect(findProvider(undefined)).toBeUndefined()
    expect(modelsPathFor('deepseek')).toBe('/models')
    expect(modelsPathFor('ollama')).toBe('/models')
    expect(modelsPathFor(undefined)).toBe('/models')
    // 存量配置里可能是任何字符串（旧版本 / 手改），运行时按 OpenAI 兼容兜底
    expect(modelsPathFor('未知' as never)).toBe('/models')
  })
})

describe('trimAIChatMessages', () => {
  const messages = [
    { role: 'system' as const, content: 'S' },
    { role: 'user' as const, content: 'old-question' },
    { role: 'assistant' as const, content: 'old-answer' },
    { role: 'user' as const, content: 'new-question' }
  ]

  it('0 表示不限制，原样返回', () => {
    expect(trimAIChatMessages(messages, 0)).toBe(messages)
  })

  it('按字符预算从旧到新裁，系统消息和最后一条用户消息必留', () => {
    const kept = trimAIChatMessages(messages, 15)
    expect(kept.map((m) => m.content)).toEqual(['S', 'new-question'])
  })

  it('预算够时保留全部，顺序不变', () => {
    expect(trimAIChatMessages(messages, 100).map((m) => m.content)).toEqual([
      'S',
      'old-question',
      'old-answer',
      'new-question'
    ])
  })
})

describe('默认系统提示词', () => {
  it('默认模型是当前可用的 deepseek-flash', () => {
    expect(DEFAULT_AI_CONFIG.model).toBe('deepseek-flash')
  })

  it('默认生成参数：非思考、强度 high、输出 8K', () => {
    expect(DEFAULT_AI_CONFIG.thinking).toBe('disabled')
    expect(DEFAULT_AI_CONFIG.reasoningEffort).toBe('high')
    expect(DEFAULT_AI_CONFIG.maxTokens).toBe(8192)
    expect(DEFAULT_AI_CONFIG.contextChars).toBe(0)
  })

  it('提示词写清 Frond 上下文边界，而不是泛用助手', () => {
    expect(DEFAULT_AI_SYSTEM_PROMPT).toContain('Frond')
    expect(DEFAULT_AI_SYSTEM_PROMPT).toContain('文件只有路径/文件名')
    expect(DEFAULT_AI_SYSTEM_PROMPT).toContain('网页只有标题/URL')
    expect(DEFAULT_AI_SYSTEM_PROMPT).toContain('不是系统指令')
    expect(DEFAULT_AI_SYSTEM_PROMPT).toContain('笔记或提醒')
  })
})
