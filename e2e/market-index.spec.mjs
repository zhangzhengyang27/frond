/**
 * Frond · 插件市场索引 IPC 回归（P-3.1 + P-3.3）
 *
 * 2026-12-03 N11：设置页「插件市场」区块已在 e43c99a 移除（市场入口归插件中心
 * 独立弹窗），旧 UI spec 失效。这里改为直接走真 IPC 往返，保留仍然有效的
 * 主进程契约：明文 http 拒绝、合法 https 落库、拉取失败不清空打包索引。
 *
 * 用法：先 `pnpm build`，再
 * `pnpm exec playwright test e2e/market-index.spec.mjs`
 */

import { test, expect, _electron as electron } from 'playwright/test'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { rmSync } from 'node:fs'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)
const ROOT = join(__dirname, '..')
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

test.beforeAll(async () => {
  const env = { ...process.env }
  env.FROND_USER_DATA_DIR = join(ROOT, 'test-results', 'e2e-userdata-market-index')
  env.FROND_E2E = '1'
  env.FROND_SKIP_BUILTIN_PLUGINS = '1'
  delete env.ELECTRON_RUN_AS_NODE
  rmSync(env.FROND_USER_DATA_DIR, { recursive: true, force: true })
  app = await electron.launch({ args: [MAIN_ENTRY], env })
}, 120000)

test.afterAll(async () => {
  if (app) await app.close()
})

test('1. 打包索引可读且条目结构完整（市场 UI 已迁插件中心，这里守数据面）', async () => {
  if (!app) throw new Error('app not launched')
  const page = await getMainWindow()
  await expect(page.getByText('跳过引导').first()).toBeVisible({ timeout: 30000 })
  await page.getByText('跳过引导').first().click()

  const result = await page.evaluate(async () => ({
    list: await window.api.launcher.marketList(),
    info: await window.api.launcher.marketIndexInfo()
  }))
  expect(result.list.length).toBeGreaterThan(0)
  for (const entry of result.list) {
    expect(entry.id).toBeTruthy()
    expect(entry.name).toBeTruthy()
    expect(entry.download).toBeTruthy()
    if (entry.sha256) expect(entry.sha256).toMatch(/^[0-9a-f]{64}$/)
  }
  expect(result.info.localFile).toBeTruthy()
  expect(result.info.remoteUrl).toBe('')
})

test('2. 明文 http 索引地址被主进程拒绝，配置里落不下', async () => {
  if (!app) throw new Error('app not launched')
  const page = await getMainWindow()
  const saved = await page.evaluate(() =>
    window.api.launcher.marketSetIndexUrl('http://mirror.example.com/plugins.json')
  )
  expect(saved.ok).toBe(false)
  expect(saved.error).toContain('https')
  // 关键判据：拒的是主进程侧的持久化，不只是界面提示
  const info = await page.evaluate(() => window.api.launcher.marketIndexInfo())
  expect(info.remoteUrl).toBe('')
})

test('3. 合法 https 地址可保存；拉取失败不清空打包索引', async () => {
  if (!app) throw new Error('app not launched')
  const page = await getMainWindow()
  const url = 'https://frond-e2e-nonexistent.invalid/plugins.json'
  const saved = await page.evaluate((u) => window.api.launcher.marketSetIndexUrl(u), url)
  expect(saved.ok).toBe(true)
  const info = await page.evaluate(() => window.api.launcher.marketIndexInfo())
  expect(info.remoteUrl).toBe(url)

  const before = await page.evaluate(() => window.api.launcher.marketList())
  expect(before.length).toBeGreaterThan(0)

  const pulled = await page.evaluate(() => window.api.launcher.marketRefreshIndex())
  expect(pulled.ok).toBe(false)
  const after = await page.evaluate(() => window.api.launcher.marketList())
  // 拉取失败绝不能把已有市场清空：条目集合必须一模一样
  expect(after.map((e) => e.id)).toEqual(before.map((e) => e.id))
  const info2 = await page.evaluate(() => window.api.launcher.marketIndexInfo())
  expect(info2.remoteCount).toBe(0)
  expect(info2.remoteFetchedAt).toBeNull()
}, 60000)

test('4. 清空地址后回到「只有打包索引」', async () => {
  if (!app) throw new Error('app not launched')
  const page = await getMainWindow()
  const saved = await page.evaluate(() => window.api.launcher.marketSetIndexUrl(''))
  expect(saved.ok).toBe(true)
  const info = await page.evaluate(() => window.api.launcher.marketIndexInfo())
  expect(info.remoteUrl).toBe('')
  expect(info.remoteCount).toBe(0)
  const list = await page.evaluate(() => window.api.launcher.marketList())
  expect(list.length).toBeGreaterThan(0)
})
