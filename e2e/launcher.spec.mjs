/**
 * Frond · E2E：胶囊主链路（B62 重建）
 *
 * 原文件在事故恢复期被工具回执覆盖，只剩一条 test.skip，B62 挂了两个月。
 * 这里按现存碎片 spec 的骨架重写「一条查询走完全程」，钉的是链路本身：
 *
 *  1. 唤起（launcher.show）→ 胶囊窗真的可见、输入框拿到焦点；
 *  2. 输入 → 结果列表出现静态模块行（`BuiltinCommandProvider`，不依赖插件）；
 *  3. 回车执行 → 模块开**沉浸式独立窗**（`/pomodoro?immersive=1`），胶囊收起；
 *  4. 搜索历史落库（执行那条查询词，P2-9）；
 *  5. 再唤起 → 根态 ESC 收起胶囊。
 *
 * 插件形态与参数槽不在这里重复：`plugin-args` / `plugin-arg-slots` 已经把
 * 「插件命令 → 参数 → 执行」跑穿了；本文件只保证主链路不再零覆盖。
 *
 * 用法：先 `pnpm build`，再 `pnpm exec playwright test e2e/launcher.spec.mjs`
 */

import { test, expect, _electron as electron } from 'playwright/test'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { rmSync } from 'node:fs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const MAIN_ENTRY = join(ROOT, 'out/main/index.js')

/** 静态模块行：与 FROND_SKIP_BUILTIN_PLUGINS=1 无关（不走插件安装链） */
const QUERY = '番茄'
const EXPECTED_TITLE = '番茄钟'

let app = null

const getMainWindow = async () => {
  const deadline = Date.now() + 30000
  while (Date.now() < deadline) {
    for (const w of app.windows()) {
      try {
        const u = w.url()
        // 按 URL 认窗：主窗与胶囊窗 title 都含 Frond，按 title 会认错（见项目记忆）
        if (/\/index\.html/.test(u) && !/launcher\.html/.test(u)) return w
      } catch {
        /* 尚未就绪 */
      }
    }
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error(
    `找不到主窗：${app
      .windows()
      .map((w) => w.url())
      .join(' | ')}`
  )
}

const getCapsuleWindow = async () => {
  const deadline = Date.now() + 10000
  while (Date.now() < deadline) {
    for (const w of app.windows()) {
      try {
        if (w.url().includes('launcher.html')) return w
      } catch {
        /* 窗口可能已关闭 */
      }
    }
    await new Promise((r) => setTimeout(r, 200))
  }
  return null
}

/** 胶囊的原生可见态：page.isVisible() 看的是 DOM，不是 BrowserWindow */
const capsuleVisible = () =>
  app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w.getTitle().includes('Launcher'))
    return win ? win.isVisible() : false
  })

const findWindowByUrl = async (needle, timeout = 15000) => {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    for (const w of app.windows()) {
      try {
        if (w.url().includes(needle)) return w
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
  env.FROND_USER_DATA_DIR = join(ROOT, 'test-results', 'e2e-userdata-launcher')
  env.FROND_E2E = '1'
  env.FROND_SKIP_BUILTIN_PLUGINS = '1'
  delete env.ELECTRON_RUN_AS_NODE
  rmSync(env.FROND_USER_DATA_DIR, { recursive: true, force: true })
  app = await electron.launch({ args: [MAIN_ENTRY], env })
}, 120000)

test.afterAll(async () => {
  if (app) await app.close()
})

test.describe.configure({ timeout: 90000 })

test('唤起 → 搜索 → 回车执行模块：开沉浸窗、胶囊收起、历史落库', async () => {
  const main = await getMainWindow()
  await main.waitForLoadState('domcontentloaded')
  await main.evaluate(async () => {
    if (window.api?.preferences?.setOnboardingCompleted) {
      await window.api.preferences.setOnboardingCompleted()
    }
  })

  await main.evaluate(() => window.api.launcher.show())
  const capsule = await getCapsuleWindow()
  expect(capsule, '10s 内没等到胶囊窗').toBeTruthy()
  await capsule.waitForLoadState('domcontentloaded')
  await expect.poll(capsuleVisible, { timeout: 10000 }).toBe(true)

  const input = capsule.locator('.launcher-search-input')
  await expect(input).toBeFocused({ timeout: 10000 })
  await input.fill(QUERY)

  const rows = capsule.locator('.launcher-result')
  // 只等「有行」不够：静态命令是异步批次，先到的是兜底行（搜索网页/文件），
  // 这时回车执行的是兜底命令。必须等到目标那一行真的出现再动手。
  //
  // 认行要认**标题开头**而不是「行里含这三个字」：`开始专注` 的副标题也写着
  // 「暂停番茄钟」，按 hasText 会先抓到它，回车就变成开内联页而不是模块窗。
  let targetIndex = -1
  await expect
    .poll(
      async () => {
        targetIndex = await capsule.evaluate(() => {
          const list = [...document.querySelectorAll('.launcher-result')]
          return list.findIndex((r) => {
            // 标题与副标题挤在同一个 .launcher-result-title 里，先把副标题摘掉再比，
            // 否则「开始专注」（副标题含番茄钟）也会被算成命中
            const clone = r.querySelector('.launcher-result-title')?.cloneNode(true)
            clone?.querySelector('.launcher-result-subtitle')?.remove()
            const title = (clone?.textContent ?? '').trim()
            const badge = (r.querySelector('.launcher-result-badge')?.textContent ?? '').trim()
            return title === '番茄钟' && badge === '功能'
          })
        })
        return targetIndex
      },
      { timeout: 20000 }
    )
    .toBeGreaterThanOrEqual(0)
  const target = rows.nth(targetIndex)

  // 用键盘把选中态走到目标行（不依赖排序，也顺带把 ↑↓ 导航跑一遍）
  const selectTarget = async () => {
    for (let i = 0; i < 10; i++) {
      if ((await target.getAttribute('aria-selected')) === 'true') return true
      await input.press('ArrowDown')
      await new Promise((r) => setTimeout(r, 120))
    }
    return (await target.getAttribute('aria-selected')) === 'true'
  }
  expect(await selectTarget(), '键盘走不到「番茄钟」这一行').toBe(true)

  await input.press('Enter')

  // 模块行 → 沉浸式独立窗；胶囊收起（不是关掉进程）
  const moduleWin = await findWindowByUrl('/pomodoro')
  expect(moduleWin, '回车后 15s 内没开出 /pomodoro 沉浸窗').toBeTruthy()
  await moduleWin.waitForLoadState('domcontentloaded')
  await expect.poll(capsuleVisible, { timeout: 10000 }).toBe(false)

  // P2-9：执行时把当前查询词记入搜索历史
  await expect
    .poll(
      async () => {
        const history = await main.evaluate(() => window.api.searchHistory.get())
        return Array.isArray(history) ? history : []
      },
      { timeout: 10000 }
    )
    .toContain(QUERY)
})

test('再唤起：根态 ESC 收起胶囊', async () => {
  const main = await getMainWindow()
  await main.evaluate(() => window.api.launcher.show())
  const capsule = await getCapsuleWindow()
  expect(capsule).toBeTruthy()
  await capsule.waitForLoadState('domcontentloaded')
  await expect.poll(capsuleVisible, { timeout: 10000 }).toBe(true)

  await capsule.locator('.launcher-search-input').press('Escape')
  await expect.poll(capsuleVisible, { timeout: 10000 }).toBe(false)
})

test('frond://run/<key>：深链直接执行命中的命令（B4）', async () => {
  const main = await getMainWindow()

  // 先关掉上一条用例开的番茄窗：按 URL 找窗会命中旧的，等于什么都没验
  for (const w of app.windows()) {
    try {
      if (w.url().includes('/pomodoro')) await w.close()
    } catch {
      /* 已经关了 */
    }
  }
  await main.evaluate(() => window.api.launcher.hide())

  // 走真实的 second-instance 入口——与「另开一个 frond:// 链接」在 Windows 上是同一条路
  await app.evaluate(
    ({ app: electronApp }, url) => {
      electronApp.emit('second-instance', {}, ['electron', url], process.cwd(), {})
    },
    'frond://run/module%3Apomodoro'
  )

  const moduleWin = await findWindowByUrl('/pomodoro', 20000)
  expect(moduleWin, '深链 20s 内没开出 /pomodoro').toBeTruthy()
  await moduleWin.waitForLoadState('domcontentloaded')
  await expect.poll(capsuleVisible, { timeout: 10000 }).toBe(false)
})
