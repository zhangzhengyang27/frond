/**
 * Frond · E2E：AI 页「附带前台上下文」开关（P-4⑤ / B2）
 *
 * 断言三件事：
 *  - 默认关闭：进 AI 页没有预览，也没有偷偷读上下文
 *  - 点开后一定给出一个可解释状态：要么「【当前前台】应用 · 标题」，要么权限/失败提示，不能空白
 *  - 再点一次能关掉，预览清空
 *
 * 真机可能已给辅助功能权限、也可能没给，所以不断言具体读到哪个应用，
 * 只断言「开关 → 状态」的闭环。端点用 127.0.0.1:9（discard），不触网。
 *
 * 用法：先 `pnpm build`，再 `pnpm exec playwright test e2e/ai-context.spec.mjs`
 */

import { test, expect, _electron as electron } from 'playwright/test'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { rmSync } from 'node:fs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const MAIN_ENTRY = join(ROOT, 'out/main/index.js')

let app = null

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

const getCapsuleWindow = async () => {
  const deadline = Date.now() + 10000
  while (Date.now() < deadline) {
    for (const w of app.windows()) {
      try {
        if (w.url().includes('launcher.html')) return w
      } catch {
        /* noop */
      }
    }
    await new Promise((r) => setTimeout(r, 200))
  }
  return null
}

test.beforeAll(async () => {
  const env = { ...process.env }
  env.FROND_USER_DATA_DIR = join(ROOT, 'test-results', 'e2e-userdata-ai-context')
  env.FROND_E2E = '1'
  env.FROND_SKIP_BUILTIN_PLUGINS = '1'
  delete env.ELECTRON_RUN_AS_NODE
  rmSync(env.FROND_USER_DATA_DIR, { recursive: true, force: true })
  app = await electron.launch({ args: [MAIN_ENTRY], env })
}, 120000)

test.afterAll(async () => {
  if (app) await app.close()
})

test('AI 页前台上下文：默认关闭，开启后给预览或权限提示，再点能关', async () => {
  if (!app) throw new Error('app not launched')
  const main = await getMainWindow()
  await main.waitForLoadState('domcontentloaded')
  await main.evaluate(async () => {
    if (window.api?.preferences?.setOnboardingCompleted) {
      await window.api.preferences.setOnboardingCompleted()
    }
    await window.api.ai.setConfig({
      enabled: true,
      baseUrl: 'http://127.0.0.1:9/v1',
      model: 'probe-model',
      apiKey: ''
    })
  })

  // Tab = 进 AI 页并发出当前 query（B1 的既有入口），不用先配出一条「问 AI」动作
  await main.evaluate(() => window.api.launcher.show())
  const capsule = await getCapsuleWindow()
  expect(capsule).toBeTruthy()
  await capsule.waitForLoadState('domcontentloaded')
  const input = capsule.locator('.launcher-search-input')
  await input.click()
  await input.fill('上下文开关验证')
  await input.press('Tab')

  await expect(capsule.locator('.ai-chat-page')).toBeVisible({ timeout: 8000 })
  const toggle = capsule.locator('.ai-context-toggle')
  await expect(toggle).toBeVisible()
  await expect(toggle).not.toHaveClass(/active/)
  await expect(capsule.locator('.ai-context-preview')).toHaveCount(0)

  await toggle.click()
  await expect(toggle).toHaveClass(/active/)
  // 已授权 → 预览；未授权/读取失败 → 提示。两者都必须是可解释状态
  await expect(capsule.locator('.ai-context-preview, .ai-context-warn').first()).toBeVisible({
    timeout: 8000
  })
  if ((await capsule.locator('.ai-context-preview').count()) > 0) {
    await expect(capsule.locator('.ai-context-preview')).toContainText('【当前前台】')
  }

  await toggle.click()
  await expect(toggle).not.toHaveClass(/active/)
  await expect(capsule.locator('.ai-context-preview')).toHaveCount(0)
})
