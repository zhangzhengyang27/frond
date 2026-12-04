/**
 * Frond · E2E：单一 DeepSeek 模型配置
 *
 * 真起一个本机 http 服务当模型端点，走完 UI → IPC → 端点守卫 → fetch → 解析 → 回填：
 *  - 设置页只保留 DeepSeek，不再出现多 provider 切换
 *  - 默认 Base URL / 模型必须是 DeepSeek 官方值
 *  - 「探测端点」成功后模型清单要真的变成可点的芯片，点一下回填模型名
 *  - 连不上时必须说实话（含「本地端点没起来？」这类可执行的提示），不能显示 0 个模型当成功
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
    // DeepSeek 走 OpenAI 兼容的 /v1/models，返回 {data:[{id}]} 形态
    if ((req.url ?? '') === '/v1/models') {
      res.end(JSON.stringify({ data: [{ id: 'zephyr-7b' }, { id: 'alpha-4b' }] }))
    } else if ((req.url ?? '') === '/api/tags') {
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

test('1. 进入设置 → AI，只保留 DeepSeek 一套配置', async () => {
  if (!app) throw new Error('app not launched')
  const page = await getMainWindow()
  await expect(page.getByText('跳过引导').first()).toBeVisible({ timeout: 30000 })
  await page.getByText('跳过引导').first().click()
  await page.evaluate(() => {
    window.location.hash = '#/settings'
  })
  // AppIcon 的 <title> 会进可访问名，所以按名字定位不能用 exact
  await page.getByRole('button', { name: 'AI' }).first().click()

  await expect(page.getByText('DeepSeek', { exact: true }).first()).toBeVisible({
    timeout: 10000
  })
  await expect(page.getByText('仅保留这一套模型配置')).toBeVisible()
  await expect(page.getByRole('radio', { name: 'OpenRouter' })).toHaveCount(0)
  await expect(page.getByRole('radio', { name: 'Ollama（本地）' })).toHaveCount(0)

  await expect(page.getByPlaceholder('https://api.deepseek.com/v1')).toHaveValue(
    'https://api.deepseek.com/v1'
  )
  await expect(page.getByPlaceholder('deepseek-flash')).toHaveValue('deepseek-flash')
  await expect(page.locator('textarea').first()).toHaveValue(/你是 Frond 的内置 AI 助手/)
})

test('2. 思考模式 / 强度 / 输出与上下文预算可保存', async () => {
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
  await page.getByPlaceholder('https://api.deepseek.com/v1').fill(`${origin}/v1`)
  await thinking.getByRole('radio', { name: '开启' }).click()
  await page.getByTestId('ai-reasoning-effort').getByRole('radio', { name: '最高' }).click()
  await expect(page.getByRole('slider', { name: 'AI 温度' })).toBeDisabled()
  await page.getByTestId('ai-max-tokens').fill('16384')
  await page.getByTestId('ai-context-chars').fill('12000')
  await page.getByRole('button', { name: '保存配置' }).click()
  await expect(page.getByText('已保存')).toBeVisible()

  const cfg = await page.evaluate(() => window.api.ai.getConfig())
  expect(cfg.thinking).toBe('enabled')
  expect(cfg.reasoningEffort).toBe('max')
  expect(cfg.maxTokens).toBe(16384)
  expect(cfg.contextChars).toBe(12000)
})

test('3. 探测本机端点：模型清单回来并可点选回填', async () => {
  if (!app) throw new Error('app not launched')
  const page = await getMainWindow()
  const baseUrlInput = page.getByPlaceholder('https://api.deepseek.com/v1')
  await baseUrlInput.fill(`${origin}/v1`)
  await page.getByRole('button', { name: '探测端点' }).click()

  await expect(page.getByTestId('ai-probe-msg')).toContainText('连上了，2 个模型', {
    timeout: 20000
  })
  // 清单按字典序给出，点一个就把模型名回填进输入框
  await expect(page.getByRole('radio', { name: 'alpha-4b', exact: true })).toBeVisible()
  await page.getByRole('radio', { name: 'alpha-4b', exact: true }).click()
  await expect(page.getByPlaceholder('deepseek-flash')).toHaveValue('alpha-4b')
})

test('4. 连不上要说实话，不能拿空清单当成功', async () => {
  if (!app) throw new Error('app not launched')
  const page = await getMainWindow()
  // 一个确定没人监听的端口（本用例的 server 端口 +1，close 之后同理）
  await page.getByPlaceholder('https://api.deepseek.com/v1').fill('http://127.0.0.1:1/v1')
  await page.getByRole('button', { name: '探测端点' }).click()
  const msg = page.getByTestId('ai-probe-msg')
  await expect(msg).toContainText('连不上', { timeout: 20000 })
  await expect(msg).toContainText('本地端点没起来')
  await expect(page.getByRole('button', { name: 'alpha-4b', exact: true })).toHaveCount(0)
})
