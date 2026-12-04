import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest'
import { createServer, type Server } from 'node:http'
import { AddressInfo } from 'node:net'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * 模型端点探测 **真联网**回归。
 *
 * 不打 mock：起一个真的 127.0.0.1 http 服务，把 AI 配置指过去，
 * 让 assertAiEndpointAllowed → URL 拼接 → fetch → parseModelList 整条链子跑通。
 * DG-1=A 后恢复多 provider：DeepSeek 仍走 /models，Ollama 走 /api/tags；
 * 非 DeepSeek 请求体不得携带 thinking / reasoning_effort。
 */
const __userData = join(mkdtempSync(join(tmpdir(), 'frond-ai-byom-')), 'userData')
vi.mock('electron', () => ({
  app: { getPath: () => __userData, getVersion: () => '0.0.0-test', isReady: () => true },
  ipcMain: { handle: () => {} },
  BrowserWindow: { getAllWindows: () => [] }
}))

import Database from 'better-sqlite3'
import { migrations } from '../../db/migrations'
import { database } from '../../db/database'
import { setAIConfig, listModels, isAIConfigured, runPrompt } from '../AIService'
import { prefRepository } from '../../db/repos'

function injectDb(db: Database.Database): void {
  ;(database as unknown as { db: Database.Database | null }).db = db
}

let server: Server
let origin = ''
let lastChatBody: Record<string, unknown> | null = null
let lastChatHeaders: Record<string, string | string[] | undefined> = {}

beforeAll(async () => {
  server = createServer((req, res) => {
    const url = req.url ?? ''
    const send = (code: number, body: unknown): void => {
      res.writeHead(code, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(body))
    }
    if (url === '/v1/chat/completions') {
      let raw = ''
      req.on('data', (chunk) => {
        raw += String(chunk)
      })
      req.on('end', () => {
        lastChatBody = JSON.parse(raw) as Record<string, unknown>
        lastChatHeaders = req.headers
        send(200, { choices: [{ message: { content: 'ok' } }] })
      })
      return
    }
    if (url === '/v1/models') {
      send(200, { data: [{ id: 'model-b' }, { id: 'model-a' }] })
      return
    }
    if (url === '/api/tags') {
      send(200, { models: [{ name: 'llama3.2:latest' }] })
      return
    }
    if (url.startsWith('/v1/noauth')) {
      send(401, { error: { message: 'bad key' } })
      return
    }
    if (url.startsWith('/v1/garbage')) {
      send(200, { hello: 'world' })
      return
    }
    if (url.startsWith('/v1/plain')) {
      res.writeHead(200, { 'Content-Type': 'text/plain' })
      res.end('not json at all')
      return
    }
    send(404, { error: 'no route' })
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(() => {
  server.close()
})

beforeEach(() => {
  lastChatBody = null
  lastChatHeaders = {}
  injectDb(new Database(':memory:'))
  for (const m of migrations) {
    // 每个用例一本新库：setAIConfig 写的是 pref_preferences
    const db = (database as unknown as { db: Database.Database }).db
    const tx = db.transaction(() => {
      m.up(db)
      db.prepare('INSERT INTO meta (version, applied_at) VALUES (?, ?)').run(m.version, Date.now())
    })
    tx()
  }
})

describe('chat 请求参数（真起本地服务）', () => {
  it('开启思考：发送 thinking.type + reasoning_effort，max_tokens 用配置值', async () => {
    await setAIConfig({
      enabled: true,
      baseUrl: `${origin}/v1`,
      model: 'deepseek-flash',
      maxTokens: 16384,
      thinking: 'enabled',
      reasoningEffort: 'max'
    })
    const res = await runPrompt('hello')
    expect(res.ok).toBe(true)
    expect(lastChatBody).toMatchObject({
      model: 'deepseek-flash',
      max_tokens: 16384,
      thinking: { type: 'enabled' },
      reasoning_effort: 'max'
    })
  })

  it('关闭思考：thinking.type=disabled，且不发送 reasoning_effort', async () => {
    await setAIConfig({
      enabled: true,
      baseUrl: `${origin}/v1`,
      model: 'deepseek-flash',
      thinking: 'disabled',
      reasoningEffort: 'low'
    })
    const res = await runPrompt('hello')
    expect(res.ok).toBe(true)
    expect(lastChatBody).toMatchObject({
      thinking: { type: 'disabled' }
    })
    expect(lastChatBody).not.toHaveProperty('reasoning_effort')
  })

  it('非 DeepSeek provider：不发 thinking / reasoning_effort，也不发空 Bearer', async () => {
    await setAIConfig({
      enabled: true,
      provider: 'ollama',
      baseUrl: `${origin}/v1`,
      model: 'llama3.2',
      apiKey: '',
      thinking: 'enabled',
      reasoningEffort: 'max'
    })
    const res = await runPrompt('hello')
    expect(res.ok).toBe(true)
    expect(lastChatBody).toMatchObject({ model: 'llama3.2' })
    expect(lastChatBody).not.toHaveProperty('thinking')
    expect(lastChatBody).not.toHaveProperty('reasoning_effort')
    expect(lastChatHeaders.authorization).toBeUndefined()
  })

  it('本地 provider 即使存过 Key，也不往端点发 Authorization', async () => {
    await setAIConfig({
      enabled: true,
      provider: 'ollama',
      baseUrl: `${origin}/v1`,
      model: 'llama3.2',
      apiKey: 'sk-should-not-leak'
    })
    const res = await runPrompt('hello')
    expect(res.ok).toBe(true)
    expect(lastChatHeaders.authorization).toBeUndefined()
  })
})

describe('listModels（真起本地服务）', () => {
  it('本地端点没有 key 也算配好，并能拉到 OpenAI 形态的清单', async () => {
    await setAIConfig({ enabled: true, baseUrl: `${origin}/v1`, model: 'model-a', apiKey: '' })
    expect(isAIConfigured()).toBe(true) // 旧口径（要求 key）会把这条判成未配置
    const res = await listModels()
    expect(res.ok).toBe(true)
    expect(res.models).toEqual(['model-a', 'model-b'])
    expect(res.url).toBe(`${origin}/v1/models`)
  })

  it('provider=ollama：模型清单走 /api/tags，不用 OpenAI 的 /models', async () => {
    await setAIConfig({
      enabled: true,
      provider: 'ollama',
      baseUrl: `${origin}/v1`,
      model: 'llama3.2'
    })
    const res = await listModels()
    expect(res.url).toBe(`${origin}/api/tags`)
    expect(res.ok).toBe(true)
    expect(res.models).toEqual(['llama3.2:latest'])
  })

  it('端点回 401：ok=false 且把状态码带出来（界面要能说出为什么）', async () => {
    await setAIConfig({ enabled: true, baseUrl: `${origin}/v1/noauth`, model: 'x' })
    const res = await listModels()
    expect(res.ok).toBe(false)
    expect(res.error).toContain('401')
    expect(res.models).toEqual([])
  })

  it('端点回 404：提示检查 Base URL 是否漏了 /v1，而不是只甩状态码', async () => {
    await setAIConfig({ enabled: true, baseUrl: `${origin}/v1/missing`, model: 'x' })
    const res = await listModels()
    expect(res.ok).toBe(false)
    expect(res.error).toContain('404')
    expect(res.error).toContain('Base URL')
  })

  it('回 200 但不是认识的形态 → 明确说「没返回可识别的模型列表」，不报空列表当成功', async () => {
    await setAIConfig({ enabled: true, baseUrl: `${origin}/v1/garbage`, model: 'x' })
    const res = await listModels()
    expect(res.ok).toBe(false)
    expect(res.error).toContain('没返回可识别的模型列表')
  })

  it('回的不是 JSON → 归到连不上，本地端点提示「没起来」', async () => {
    await setAIConfig({ enabled: true, baseUrl: `${origin}/v1/plain`, model: 'x' })
    const res = await listModels()
    expect(res.ok).toBe(false)
    expect(res.error).toContain('本地端点没起来')
  })

  it('SSRF：指向链路本地/元数据地址一律拒', async () => {
    // 保存这一关就先拦了（比等 listModels 去发请求更早、也更少留一次错误配置），
    // 所以这里断言的是「进不去」这件事，而不是它在哪一层被挡
    await expect(
      setAIConfig({ enabled: true, baseUrl: 'http://169.254.169.254/v1', model: 'x' })
    ).rejects.toThrow(/受限|元数据/)
    // 存量库里可能已经有这样的地址（守卫是后加的）：发请求前还要再过一遍
    prefRepository.set(
      'ai.config',
      JSON.stringify({
        enabled: true,
        baseUrl: 'http://169.254.169.254/v1',
        model: 'x',
        apiKey: 'k'
      })
    )
    const res = await listModels()
    expect(res.ok).toBe(false)
    expect(res.error).toMatch(/受限|元数据/)
  })
})
