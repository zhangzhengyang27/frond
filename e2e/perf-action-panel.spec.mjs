/**
 * WP2-01 性能门禁：动作面板从按键到 DOM 可见的 p95 < 150ms。
 *
 * 口径：在真实 Electron 渲染进程里，从 input 收到 ⌘/Ctrl+K 的 keydown 开始，
 * 到 `[data-testid=action-panel]` 出现在 DOM 为止（不含截图/像素合成）。
 * 每个样本都先确定面板关闭，避免测到“已经打开”的假 0ms。
 *
 * 用法：pnpm build && pnpm exec playwright test e2e/perf-action-panel.spec.mjs
 */
import { test, expect, _electron as electron } from 'playwright/test'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { rmSync, writeFileSync, mkdirSync } from 'node:fs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const MAIN_ENTRY = join(ROOT, 'out/main/index.js')
const SAMPLES = 20

let app = null

const getWindow = async (predicate, timeout = 30000) => {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    for (const w of app.windows()) {
      try {
        if (predicate(w.url())) return w
      } catch {
        /* noop */
      }
    }
    await new Promise((r) => setTimeout(r, 150))
  }
  return null
}

test.beforeAll(async () => {
  const env = { ...process.env }
  env.FROND_USER_DATA_DIR = join(ROOT, 'test-results', 'e2e-userdata-perf-panel')
  env.FROND_E2E = '1'
  env.FROND_SKIP_BUILTIN_PLUGINS = '1'
  delete env.ELECTRON_RUN_AS_NODE
  rmSync(env.FROND_USER_DATA_DIR, { recursive: true, force: true })
  app = await electron.launch({ args: [MAIN_ENTRY], env })
}, 120000)

test.afterAll(async () => {
  if (app) await app.close()
})

test('动作面板 p95 < 150ms（20 次真实按键）', async () => {
  if (!app) throw new Error('app not launched')
  const main = await getWindow((url) => /\/index\.html/.test(url))
  expect(main).toBeTruthy()
  await main.waitForLoadState('domcontentloaded')
  await main.evaluate(async () => {
    if (window.api?.preferences?.setOnboardingCompleted) {
      await window.api.preferences.setOnboardingCompleted()
    }
  })
  await main.evaluate(() => window.api.launcher.show())
  const capsule = await getWindow((url) => url.includes('launcher.html'), 10000)
  expect(capsule).toBeTruthy()
  await capsule.waitForLoadState('domcontentloaded')

  const input = capsule.locator('.launcher-search-input')
  await input.click()
  await input.fill('番茄')
  await expect(capsule.locator('.launcher-result').first()).toBeVisible({ timeout: 15000 })

  const panel = capsule.locator('[data-testid=action-panel]')
  const times = []
  for (let i = 0; i < SAMPLES; i += 1) {
    await expect(panel).toHaveCount(0, { timeout: 5000 })
    await input.click()
    const ms = await capsule.evaluate(async () => {
      const input = document.querySelector('.launcher-search-input')
      if (!(input instanceof HTMLElement)) return -1
      input.focus()
      return await new Promise((resolve) => {
        let settled = false
        const done = (value) => {
          if (settled) return
          settled = true
          observer.disconnect()
          resolve(value)
        }
        const observer = new MutationObserver(() => {
          if (document.querySelector('[data-testid=action-panel]')) {
            // 插入 DOM 后再等两帧，避免把“节点刚挂上、还没画”算成 0–2ms
            requestAnimationFrame(() => {
              requestAnimationFrame(() => done(performance.now() - start))
            })
          }
        })
        const start = performance.now()
        observer.observe(document.body, { childList: true, subtree: true })
        input.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'k',
            code: 'KeyK',
            metaKey: true,
            ctrlKey: true,
            bubbles: true,
            cancelable: true
          })
        )
        setTimeout(() => done(-1), 2000)
      })
    })
    expect(ms, `第 ${i + 1} 次没等到面板`).toBeGreaterThanOrEqual(0)
    times.push(ms)
    await expect(panel).toBeVisible({ timeout: 5000 })
    await input.press('Escape')
  }

  const sorted = [...times].sort((a, b) => a - b)
  const p95 = sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)]
  const result = {
    spec: 'action-panel',
    samples: times.length,
    p50: sorted[Math.floor(sorted.length * 0.5)],
    p95,
    max: sorted[sorted.length - 1],
    budgetMs: 150,
    passed: p95 < 150,
    at: new Date().toISOString()
  }
  mkdirSync(join(ROOT, 'test-results'), { recursive: true })
  writeFileSync(
    join(ROOT, 'test-results', 'perf-action-panel.json'),
    JSON.stringify(result, null, 2)
  )
  console.log('[perf-action-panel]', JSON.stringify(result))
  expect(p95, `p95=${p95.toFixed(1)}ms`).toBeLessThan(150)
})
