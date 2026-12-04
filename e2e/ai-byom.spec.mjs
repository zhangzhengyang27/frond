/**
 * Frond · E2E：多 Provider 模型配置（DG-1=A）
 *
 * 真起一个本机 http 服务当模型端点，走完 UI → IPC → 端点守卫 → fetch → 解析 → 回填：
 *  - 设置页恢复服务方切换：DeepSeek 默认，OpenAI / Ollama / LM Studio /
 *    OpenRouter / 通义 / 自定义端点可选
 *  - 本地 provider 不需要 Key，且不显示 DeepSeek 专属思考参数
 *  - 探测端点按 provider 走各自清单路径（OpenAI 兼容 /models，Ollama /api/tags）
 *  - 连不上时必须说实话（含「本地端点没起来？」这类可执行的提示）
 *  - 能力标记（工具 / 视觉 / 嵌入 / 上下文窗口）能保存
 *
 * 用法：先 `pnpm build`，再 `pnpm exec playwright test e2e/ai-byom.spec.mjs`
 */

import { test, expect, _electron as electron } from 'playwright/test'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { rmSync } from 'node:fs'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const ROOT = join(__dirname, '..')
const MAIN_ENTRY = join(ROOT, 'out/main/index.js')

let app = null
let server = null
let origin = ''

const getMainWindow = async () => {
  const deadline = Date.now() + 30000
  while (Date.now() < deadline) {
    for (const w of app.windows()) {
      try {
        if (/\/index\.html/.test(w.url())) return w
      } catch {
        /* 窗口可能已关闭 */
      }
    }
    await new Promise((r) => setTimeout(r, 200))
  }
  return app.firstWindow()
}

test.beforeAll(async () => {
  server = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    // OpenAI 兼容走 /v1/models，返回 {data:[{id}]} 形态
    if ((req.url ?? '') === '/v1/models') {
      res.end(JSON.stringify({ data: [{ id: 'zephyr-7b' }, { id: 'alpha-4b' }] }))
    } else if ((req.url ?? '') === '/api/tags') {
      // Ollama 的清单不在 /v1 下
      res.end(JSON.stringify({ models: [{ name: 'zephyr-7b' }, { name: 'alpha-4b' }] }))
    } else {
      res.end(JSON.stringify({ data: [] }))
    }
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  origin = `http://127.0.0.1:${server.address().port}`

  const env = { ...process.env }
  env.FROND_USER_DATA_DIR = join(ROOT, 'test-results', 'e2e-userdata-ai-byom')
  env.FROND_E2E = '1'
  delete env.ELECTRON_RUN_AS_NODE
  rmSync(env.FROND_USER_DATA_DIR, { recursive: true, force: true })
  app = await electron.launch({ args: [MAIN_ENTRY], env })
}, 120000)

test.afterAll(async () => {
  if (app) await app.close()
  if (server) server.close()
})

test('1. 进入设置 → AI，服务方列表恢复且 DeepSeek 默认', async () => {
  if (!app) throw new Error('app not launched')
  const page = await getMainWindow()
  await expect(page.getByText('跳过引导').first()).toBeVisible({ timeout: 30000 })
  await page.getByText('跳过引导').first().click()
  await page.evaluate(() => {
    window.location.hash = '#/settings'
  })
  // AppIcon 的 <title> 会进可访问名，所以按名字定位不能用 exact
  await page.getByRole('button', { name: 'AI' }).first().click()

  await expect(page.getByRole('radio', { name: 'DeepSeek' })).toHaveAttribute(
    'aria-checked',
    'true',
    { timeout: 10000 }
  )
  await expect(page.getByRole('radio', { name: 'OpenAI' })).toBeVisible()
  await expect(page.getByRole('radio', { name: 'Ollama（本地）' })).toBeVisible()
  await expect(page.getByRole('radio', { name: 'LM Studio（本地）' })).toBeVisible()
  await expect(page.getByRole('radio', { name: 'OpenRouter' })).toBeVisible()
  await expect(page.getByRole('radio', { name: '通义千问' })).toBeVisible()
  await expect(page.getByRole('radio', { name: '自定义端点' })).toBeVisible()

  await expect(page.getByTestId('ai-base-url')).toHaveValue('https://api.deepseek.com/v1')
  await expect(page.getByTestId('ai-model')).toHaveValue('deepseek-flash')
  await expect(page.getByTestId('ai-api-key')).toBeVisible()
  await expect(page.getByTestId('ai-thinking')).toBeVisible()
  await expect(page.locator('textarea').first()).toHaveValue(/你是 Frond 的内置 AI 助手/)
})

test('2. 切到 Ollama：本地免 Key，隐藏 DeepSeek 专属思考参数', async () => {
  if (!app) throw new Error('app not launched')
  const page = await getMainWindow()
  await page.getByRole('radio', { name: 'Ollama（本地）' }).click()

  await expect(page.getByTestId('ai-base-url')).toHaveValue('http://127.0.0.1:11434/v1')
  await expect(page.getByTestId('ai-model')).toHaveValue('llama3.2')
  await expect(page.getByText('本地端点无需 API Key，直接连接模型服务。')).toBeVisible()
  await expect(page.getByTestId('ai-api-key')).toHaveCount(0)
  await expect(page.getByTestId('ai-thinking')).toHaveCount(0)
  await expect(page.getByText(/思考参数是 DeepSeek 专属/)).toBeVisible()

  // 切回 DeepSeek，思考参数与 Key 输入恢复
  await page.getByRole('radio', { name: 'DeepSeek' }).click()
  await expect(page.getByTestId('ai-thinking')).toBeVisible()
  await expect(page.getByTestId('ai-api-key')).toBeVisible()
  await expect(page.getByTestId('ai-base-url')).toHaveValue('https://api.deepseek.com/v1')
})

test('3. 思考模式 / 强度 / 输出与上下文预算可保存', async () => {
  if (!app) throw new Error('app not launched')
  const page = await getMainWindow()
  const thinking = page.getByTestId('ai-thinking')
  await expect(thinking.getByRole('radio', { name: '关闭' })).toHaveAttribute(
    'aria-checked',
    'true'
  )
  await expect(page.getByTestId('ai-max-tokens')).toHaveValue('8192')
  await expect(page.getByTestId('ai-context-chars')).toHaveValue('0')

  // 保存会过端点守卫；本机代理可能把 api.deepseek.com 解析到 fake-ip，
  // E2E 用本地端点验证配置持久化，不依赖外网。
  await page.getByTestId('ai-base-url').fill(`${origin}/v1`)
  await thinking.getByRole('radio', { name: '开启' }).click()
  await page.getByTestId('ai-reasoning-effort').getByRole('radio', { name: '最高' }).click()
  await expect(page.getByRole('slider', { name: 'AI 温度' })).toBeDisabled()
  await page.getByTestId('ai-max-tokens').fill('16384')
  await page.getByTestId('ai-context-chars').fill('12000')
  await page.getByRole('button', { name: '保存配置' }).click()
  await expect(page.getByText('已保存')).toBeVisible()

  const cfg = await page.evaluate(() => window.api.ai.getConfig())
  expect(cfg.provider).toBe('deepseek')
  expect(cfg.thinking).toBe('enabled')
  expect(cfg.reasoningEffort).toBe('max')
  expect(cfg.maxTokens).toBe(16384)
  expect(cfg.contextChars).toBe(12000)
})

test('4. 探测 Ollama 端点：走 /api/tags，模型清单可点选回填', async () => {
  if (!app) throw new Error('app not launched')
  const page = await getMainWindow()
  await page.getByRole('radio', { name: 'Ollama（本地）' }).click()
  await page.getByTestId('ai-base-url').fill(`${origin}/v1`)
  await page.getByRole('button', { name: '探测端点' }).click()

  await expect(page.getByTestId('ai-probe-msg')).toContainText('连上了，2 个模型', {
    timeout: 20000
  })
  // 清单按字典序给出，点一个就把模型名回填进输入框
  await expect(page.getByRole('radio', { name: 'alpha-4b', exact: true })).toBeVisible()
  await page.getByRole('radio', { name: 'alpha-4b', exact: true }).click()
  await expect(page.getByTestId('ai-model')).toHaveValue('alpha-4b')

  const cfg = await page.evaluate(() => window.api.ai.getConfig())
  expect(cfg.provider).toBe('ollama')
  expect(cfg.baseUrl).toBe(`${origin}/v1`)
})

test('5. 连不上要说实话，不能拿空清单当成功', async () => {
  if (!app) throw new Error('app not launched')
  const page = await getMainWindow()
  await page.getByRole('radio', { name: '自定义端点' }).click()
  // 一个确定没人监听的端口
  await page.getByTestId('ai-base-url').fill('http://127.0.0.1:1/v1')
  await page.getByRole('button', { name: '探测端点' }).click()
  const msg = page.getByTestId('ai-probe-msg')
  await expect(msg).toContainText('连不上', { timeout: 20000 })
  await expect(msg).toContainText('本地端点没起来')
  await expect(page.getByRole('button', { name: 'alpha-4b', exact: true })).toHaveCount(0)
})

test('6. 能力标记可保存：工具 / 视觉 / 嵌入 / 上下文窗口', async () => {
  if (!app) throw new Error('app not launched')
  const page = await getMainWindow()
  await page.getByRole('radio', { name: 'DeepSeek' }).click()
  // DeepSeek 默认支持工具；视觉默认关闭
  await expect(page.getByTestId('ai-cap-tools')).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByTestId('ai-cap-vision')).toHaveAttribute('aria-checked', 'false')

  await page.getByTestId('ai-cap-tools').click()
  await page.getByTestId('ai-cap-vision').click()
  await page.getByTestId('ai-context-window').fill('32000')
  // 保存会过端点守卫，仍指向本机假端点
  await page.getByTestId('ai-base-url').fill(`${origin}/v1`)
  await page.getByRole('button', { name: '保存配置' }).click()
  await expect(page.getByText('已保存')).toBeVisible()

  const cfg = await page.evaluate(() => window.api.ai.getConfig())
  expect(cfg.capabilities).toMatchObject({
    tools: false,
    vision: true,
    embedding: false,
    contextWindow: 32000
  })
})
