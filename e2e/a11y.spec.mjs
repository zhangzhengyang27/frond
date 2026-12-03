/**
 * Frond · E2E：胶囊的无障碍结构（P-7）
 *
 * 断言的是「结构真的连上了」，不是「属性写了」：
 *  - html 有 lang（读屏的发音引擎靠它）
 *  - 搜索框是 combobox，aria-controls 指向真实存在的 listbox
 *  - aria-activedescendant 必须**指向一个真存在的 option 元素**，
 *    并且按 ↓ 之后它跟着换——悬空或钉死不动的 activedescendant 比没有更糟
 *  - 恰好一行 aria-selected=true（多选态或零选中态都不是 listbox 的语义）
 *  - listbox 的直接子节点只有 group，可见分组标题 aria-hidden
 *  - 结果数走 aria-live（「共 N 个结果」/「无结果」）
 *  - ⌘K 动作面板同样是 listbox/option，且过滤框是 combobox 并指向真实 option
 */

import { test, expect, _electron as electron } from 'playwright/test'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { rmSync } from 'node:fs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const MAIN_ENTRY = join(ROOT, 'out/main/index.js')

/**
 * 搜索词要挑「一定是静态命令行」的：早先这里搜的是「录屏」，而录屏模块 2026-10-05
 * 已整体移除——那个查询在任何环境都是 0 结果，读屏断言会挂在「没结果」而不是「结构坏了」。
 * 「番茄」命中 `module:pomodoro`，不依赖插件安装，也不受 FROND_SKIP_BUILTIN_PLUGINS 影响。
 */
const QUERY = '番茄'

/** ⌘K 的窗口内实现认 metaKey || ctrlKey（useCapsuleKeyboard），Windows 上按 Meta 会被系统吞掉 */
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control'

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
  env.FROND_USER_DATA_DIR = join(ROOT, 'test-results', 'e2e-userdata-a11y')
  env.FROND_E2E = '1'
  env.FROND_SKIP_BUILTIN_PLUGINS = '1'
  delete env.ELECTRON_RUN_AS_NODE
  rmSync(env.FROND_USER_DATA_DIR, { recursive: true, force: true })
  app = await electron.launch({ args: [MAIN_ENTRY], env })
}, 120000)

test.afterAll(async () => {
  if (app) await app.close()
})

test('1. 文档语言与两处窗口的 lang 都在', async () => {
  if (!app) throw new Error('app not launched')
  const main = await getMainWindow()
  expect(await main.evaluate(() => document.documentElement.lang)).toBe('zh-CN')
  await main.evaluate(() => window.api.launcher.show())
  const capsule = await getCapsuleWindow()
  expect(capsule).toBeTruthy()
  await capsule.waitForLoadState('domcontentloaded')
  expect(await capsule.evaluate(() => document.documentElement.lang)).toBe('zh-CN')
})

test('2. combobox ↔ listbox ↔ option 三者是连上的，且 ↓ 会带着走', async () => {
  if (!app) throw new Error('app not launched')
  const main = await getMainWindow()
  await main.evaluate(() => window.api.launcher.show())
  const capsule = await getCapsuleWindow()
  const input = capsule.locator('.launcher-search-input')
  await input.click()
  await input.fill(QUERY)
  await expect(capsule.locator('[role=option]')).not.toHaveCount(0, { timeout: 15000 })

  // 结构：input → listbox 的引用必须真能解析
  await expect(input).toHaveAttribute('role', 'combobox')
  await expect(input).toHaveAttribute('aria-controls', 'launcher-result-list')
  await expect(capsule.locator('#launcher-result-list[role=listbox]')).toHaveCount(1)

  // listbox 的直接子节点只能是 group：裸的标题 div 会被读屏当成一条空选项
  const childRoles = await capsule.evaluate(() =>
    [...(document.querySelector('#launcher-result-list')?.children ?? [])].map((el) => ({
      role: el.getAttribute('role'),
      label: el.getAttribute('aria-label'),
      labelHidden: el.querySelector('.launcher-section-label')?.getAttribute('aria-hidden')
    }))
  )
  expect(childRoles.length).toBeGreaterThan(0)
  for (const c of childRoles) {
    expect(c.role, 'listbox 里混进了非 group 子节点').toBe('group')
    expect(c.label, 'group 没有 aria-label').toBeTruthy()
    expect(c.labelHidden, '可见分组标题没对读屏隐藏').toBe('true')
  }

  // 结果数播报：读屏用户得知道还剩几条
  const live = capsule.locator('[data-testid=results-announce]')
  await expect(live).toHaveCount(1)
  await expect(live).toHaveAttribute('aria-live', 'polite')
  expect((await live.textContent())?.trim()).toMatch(/^共 \d+ 个结果$/)

  // 恰好一个选中项
  await expect(capsule.locator('[role=option][aria-selected="true"]')).toHaveCount(1)

  const firstActive = await input.getAttribute('aria-activedescendant')
  expect(firstActive, 'combobox 没有报出当前项').toBeTruthy()
  // activedescendant 指向的元素必须真实存在，且就是那个 aria-selected 的行
  await expect(capsule.locator(`#${firstActive}[role=option]`)).toHaveCount(1)
  await expect(capsule.locator(`#${firstActive}`)).toHaveAttribute('aria-selected', 'true')

  // 结果可能只有一行（↑↓ 会绕回同一行），所以按到 id 真的变化为止；
  // 断言的不是「按了」，而是 activedescendant 真的跟着高亮行走
  let secondActive = firstActive
  for (let i = 0; i < 6 && secondActive === firstActive; i++) {
    await input.press('ArrowDown')
    secondActive = await input.getAttribute('aria-activedescendant')
  }
  expect(secondActive, '↓ 之后 activedescendant 没跟着动').not.toBe(firstActive)
  await expect(capsule.locator(`#${secondActive}[role=option]`)).toHaveCount(1)
  await expect(capsule.locator('[role=option][aria-selected="true"]')).toHaveCount(1)
})

/** 让胶囊回到有结果的搜索态（冷实例要 poll，理由见上一条用例的注释） */

const readyCapsule = async (main) => {
  await main.evaluate(() => window.api.launcher.show())
  const capsule = await getCapsuleWindow()
  const input = capsule.locator('.launcher-search-input')
  await input.click()
  await expect
    .poll(
      async () => {
        await input.fill('')
        await input.fill(QUERY)
        await new Promise((r) => setTimeout(r, 200))
        return capsule.locator('[role=option]').count()
      },
      { timeout: 25000 }
    )
    .toBeGreaterThan(0)
  return { capsule, input }
}

test('3. 动作面板同样是 listbox/option', async () => {
  if (!app) throw new Error('app not launched')
  const main = await getMainWindow()
  const { capsule, input } = await readyCapsule(main)
  await input.press(`${MOD}+k`)
  const panel = capsule.locator('[data-testid=action-panel]')
  await expect(panel).toBeVisible({ timeout: 5000 })
  await expect(panel.locator('[role=listbox][aria-label="可用动作"]')).toHaveCount(1)
  await expect(panel.locator('[role=option]')).not.toHaveCount(0)
  await expect(panel.locator('[role=option][aria-selected="true"]')).toHaveCount(1)

  // 过滤框也必须是 combobox，否则 ↑↓ 换行时读屏一个字都听不到
  const filter = panel.locator('.launcher-actions-filter')
  await expect(filter).toHaveAttribute('role', 'combobox')
  await expect(filter).toHaveAttribute('aria-controls', 'launcher-action-list')
  const actActive = await filter.getAttribute('aria-activedescendant')
  expect(actActive, '动作面板的 combobox 没报出当前项').toBeTruthy()
  await expect(panel.locator(`#${actActive}[role=option][aria-selected="true"]`)).toHaveCount(1)
  await input.press('Escape')
})
