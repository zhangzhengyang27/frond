import { describe, it, expect } from 'vitest'
import {
  AI_PROVIDERS,
  aiConfigUsable,
  aiModelsUrl,
  DEFAULT_AI_CONFIG,
  DEFAULT_AI_SYSTEM_PROMPT,
  findProvider,
  isDeepSeekProvider,
  isLocalAiBaseUrl,
  modelCapabilities,
  modelsPathFor,
  parseModelList,
  providerIdFromBaseUrl,
  providerModelEndpoint,
  supportsTools,
  supportsVision,
  trimAIChatMessages
} from '../ai'

/**
 * 模型端点与可用性判定（纯函数）。
 *
 * DG-1=A：DeepSeek 默认，同时恢复 OpenAI 兼容 / Ollama / LM Studio /
 * OpenRouter / 通义 / 自定义端点。旧版本存下的 provider 或 baseUrl
 * 必须能安全推断，不能把 Ollama 配置悄悄打到 DeepSeek 上。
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
  it('DeepSeek 默认，恢复 5 个可选端点 + 自定义', () => {
    expect(AI_PROVIDERS.map((p) => p.id)).toEqual([
      'deepseek',
      'openai',
      'ollama',
      'lmstudio',
      'openrouter',
      'qwen',
      'custom'
    ])
    expect(AI_PROVIDERS[0]).toMatchObject({
      id: 'deepseek',
      baseUrl: 'https://api.deepseek.com/v1',
      model: 'deepseek-flash',
      keyRequired: true
    })
    expect(providerModelEndpoint(AI_PROVIDERS[0]!)).toBe('https://api.deepseek.com/v1/models')
  })

  it('本地端点免 Key，模型清单走各自真实路径', () => {
    const ollama = findProvider('ollama')
    expect(ollama).toMatchObject({
      baseUrl: 'http://127.0.0.1:11434/v1',
      keyRequired: false,
      modelsPath: '../api/tags'
    })
    expect(providerModelEndpoint(ollama!)).toBe('http://127.0.0.1:11434/api/tags')
    const lmstudio = findProvider('lmstudio')
    expect(lmstudio).toMatchObject({ keyRequired: false, modelsPath: '/models' })
    expect(providerModelEndpoint(lmstudio!)).toBe('http://127.0.0.1:1234/v1/models')
  })

  it('远程预设：OpenAI / OpenRouter / 通义各自端点，全部需要 Key', () => {
    expect(findProvider('openai')).toMatchObject({
      baseUrl: 'https://api.openai.com/v1',
      keyRequired: true
    })
    expect(findProvider('openrouter')).toMatchObject({
      baseUrl: 'https://openrouter.ai/api/v1',
      keyRequired: true
    })
    expect(findProvider('qwen')).toMatchObject({
      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      keyRequired: true
    })
  })

  it('未知 provider 安全回退：找不到就按默认 /models 处理', () => {
    expect(findProvider('没有这个')).toBeUndefined()
    expect(findProvider(undefined)).toBeUndefined()
    expect(modelsPathFor('deepseek')).toBe('/models')
    expect(modelsPathFor('ollama')).toBe('../api/tags')
    expect(modelsPathFor(undefined)).toBe('/models')
    // 存量配置里可能是任何字符串（旧版本 / 手改），运行时按 OpenAI 兼容兜底
    expect(modelsPathFor('未知' as never)).toBe('/models')
  })
})

describe('providerIdFromBaseUrl（旧配置推断）', () => {
  it('已知端点按 host/port 认回来，路径与末尾斜杠不影响', () => {
    expect(providerIdFromBaseUrl('http://127.0.0.1:11434/v1')).toBe('ollama')
    expect(providerIdFromBaseUrl('http://localhost:11434')).toBe('ollama')
    expect(providerIdFromBaseUrl('http://127.0.0.1:1234/v1')).toBe('lmstudio')
    expect(providerIdFromBaseUrl('https://api.openai.com/v1/')).toBe('openai')
    expect(providerIdFromBaseUrl('https://openrouter.ai/api/v1')).toBe('openrouter')
    expect(providerIdFromBaseUrl('https://dashscope.aliyuncs.com/compatible-mode/v1')).toBe('qwen')
    expect(providerIdFromBaseUrl('https://api.deepseek.com/v1')).toBe('deepseek')
  })

  it('认不出的地址返回 undefined，不硬塞成某个 provider', () => {
    expect(providerIdFromBaseUrl('https://example.com/v1')).toBeUndefined()
    expect(providerIdFromBaseUrl('')).toBeUndefined()
    expect(providerIdFromBaseUrl('不是 URL')).toBeUndefined()
  })
})

describe('模型能力标记（WP1-02）', () => {
  it('provider 给保守默认：DeepSeek 支持工具，未知本地模型默认不支持', () => {
    expect(modelCapabilities({ provider: 'deepseek' })).toMatchObject({
      tools: true,
      vision: false,
      embedding: false,
      contextWindow: 1_000_000
    })
    expect(supportsTools({ provider: 'ollama' })).toBe(false)
    expect(supportsTools({ provider: 'openai' })).toBe(true)
    expect(isDeepSeekProvider(undefined)).toBe(true)
    expect(isDeepSeekProvider('ollama')).toBe(false)
  })

  it('用户显式标记覆盖 provider 默认，缺省项保留默认', () => {
    expect(supportsTools({ provider: 'ollama', capabilities: { tools: true } })).toBe(true)
    expect(supportsVision({ provider: 'deepseek', capabilities: { vision: true } })).toBe(true)
    expect(
      modelCapabilities({ provider: 'deepseek', capabilities: { vision: true } })
    ).toMatchObject({
      tools: true,
      vision: true,
      contextWindow: 1_000_000
    })
  })

  it('contextWindow 只在正数时生效，避免 0/负数被当成有效窗口', () => {
    expect(
      modelCapabilities({ provider: 'custom', capabilities: { contextWindow: 32_000 } })
        .contextWindow
    ).toBe(32_000)
    expect(
      modelCapabilities({ provider: 'custom', capabilities: { contextWindow: 0 } }).contextWindow
    ).toBeUndefined()
    expect(
      modelCapabilities({ provider: 'custom', capabilities: { contextWindow: -1 } }).contextWindow
    ).toBeUndefined()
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
