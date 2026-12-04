/**
 * 生成 README 用的 AI 设置页截图（WP7）。
 *
 * 用法：pnpm build && node scripts/capture-demo.mjs
 * 产物：docs/assets/settings-ai.png（真实构建、真实主窗，不用 mock）
 */
import { _electron as electron } from 'playwright'
import { mkdirSync, rmSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const USER_DATA = join(ROOT, 'test-results', 'e2e-userdata-demo-shot')
rmSync(USER_DATA, { recursive: true, force: true })
mkdirSync(join(ROOT, 'docs', 'assets'), { recursive: true })

const env = { ...process.env, FROND_USER_DATA_DIR: USER_DATA, FROND_E2E: '1' }
delete env.ELECTRON_RUN_AS_NODE

const app = await electron.launch({ args: [join(ROOT, 'out/main/index.js')], env })
try {
  const deadline = Date.now() + 30_000
  let main = null
  while (Date.now() < deadline && !main) {
    for (const w of app.windows()) {
      if (/\/index\.html/.test(w.url())) {
        main = w
        break
      }
    }
    if (!main) await new Promise((r) => setTimeout(r, 200))
  }
  if (!main) throw new Error('没有等到主窗口')
  await main.waitForLoadState('domcontentloaded')
  await main.evaluate(async () => {
    await window.api?.preferences?.setOnboardingCompleted?.()
  })
  const skip = main.getByText('跳过引导', { exact: true })
  if (await skip.isVisible().catch(() => false)) {
    await skip.click()
    await new Promise((r) => setTimeout(r, 700))
  }
  await new Promise((r) => setTimeout(r, 900))
  const aiNav = main.locator('aside button').filter({ hasText: 'AI' }).first()
  if (!(await aiNav.isVisible().catch(() => false))) throw new Error('没有找到 AI 设置入口')
  await aiNav.click()
  await new Promise((r) => setTimeout(r, 500))
  await main.screenshot({ path: join(ROOT, 'docs', 'assets', 'settings-ai.png') })
  console.log('saved docs/assets/settings-ai.png')
} finally {
  await app.close()
}
