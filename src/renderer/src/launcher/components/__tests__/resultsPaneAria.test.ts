// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import ResultsPane from '../ResultsPane.vue'
import type { CommandEntry } from '@shared/commands'
import type { ScoredEntry } from '@shared/search'
import type { ResultGroup } from '../../composables/launcherInteractions'

/**
 * B6 无障碍契约：结果列表的 ARIA 结构一旦被模板重构改坏，读屏用户会先瞎，
 * 而普通单测（按文本/类名找节点）完全发现不了。这里钉四件事：
 * 1. listbox 的直接子节点只有 group（可见标题 aria-hidden，名字挂 group 上）
 * 2. 每个 option 有稳定 id，selected 唯一
 * 3. 数字徽标是键盘提示，不进朗读
 * 4. 结果数走 aria-live 播报，空态说「无结果」
 */

function makeSlot(
  title: string,
  index: number,
  badge?: string
): {
  item: ScoredEntry
  index: number
} {
  const entry = {
    key: `entry-${index}`,
    id: `id-${index}`,
    title,
    badge,
    type: 'command',
    icon: 'terminal'
  } as unknown as CommandEntry
  return { item: { entry, score: 100 } as unknown as ScoredEntry, index }
}

function makeGroups(): ResultGroup<ScoredEntry>[] {
  return [
    { label: '结果', items: [makeSlot('番茄钟', 0, '功能'), makeSlot('开始专注', 1, '功能')] },
    { label: '文件', items: [makeSlot('番茄.pdf', 2)] }
  ]
}

function setup(groups: ResultGroup<ScoredEntry>[], selectedIndex = 0) {
  return mount(ResultsPane, {
    props: {
      groups,
      selectedIndex,
      detail: null,
      detailLoading: false,
      linkPreview: null,
      linkPreviewLoading: false,
      iconBg: () => 'transparent',
      faviconOf: () => null,
      highlightParts: () => null
    },
    global: { stubs: { AppIcon: true } },
    attachTo: document.body
  })
}

function rootOf(w: ReturnType<typeof setup>): HTMLElement {
  // mount 的 .element 在 happy-dom 类型下退化成 any；这里收窄一次，避免整页 no-unsafe-*
  return w.element as unknown as HTMLElement
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('ResultsPane · ARIA 契约（B6）', () => {
  it('listbox 的直接子节点只有 group，可见分组标题 aria-hidden', () => {
    const w = setup(makeGroups())
    const listbox = rootOf(w).querySelector('[role="listbox"]')
    expect(listbox).toBeTruthy()

    // 直接子节点里不许出现「裸」文本容器：children 只含元素，应当全是 role=group
    const elementChildren = Array.from(listbox!.children) as HTMLElement[]
    expect(elementChildren.map((el) => el.getAttribute('role'))).toEqual(['group', 'group'])

    const labels = elementChildren.map((el) => el.getAttribute('aria-label'))
    expect(labels).toEqual(['结果', '文件'])

    // 视觉标题仍在，但对读屏隐身（否则会被念成一条空选项）
    const visibleLabel = elementChildren[0]!.querySelector('.launcher-section-label')!
    expect(visibleLabel.textContent?.trim()).toBe('结果')
    expect(visibleLabel.getAttribute('aria-hidden')).toBe('true')
  })

  it('每条 option 有稳定 id，且只有选中那条 aria-selected=true', () => {
    const w = setup(makeGroups(), 1)
    const options = Array.from(rootOf(w).querySelectorAll('[role="option"]')) as HTMLElement[]
    expect(options.map((el) => el.id)).toEqual([
      'launcher-opt-0',
      'launcher-opt-1',
      'launcher-opt-2'
    ])
    expect(options.map((el) => el.getAttribute('aria-selected'))).toEqual([
      'false',
      'true',
      'false'
    ])
    // 扁平下标不能因为分组而错位（键盘/数字直达都按它映射）
    expect(options.map((el) => el.getAttribute('data-index'))).toEqual(['0', '1', '2'])
  })

  it('数字徽标 aria-hidden，badge 仍可朗读', () => {
    const w = setup(makeGroups())
    const first = rootOf(w).querySelector('#launcher-opt-0')!
    const quick = first.querySelector('.launcher-result-quick')!
    expect(quick.getAttribute('aria-hidden')).toBe('true')
    expect(quick.textContent?.trim()).toBe('1')
    expect(first.querySelector('.launcher-result-badge')!.getAttribute('aria-hidden')).toBeNull()
  })

  it('结果数走 aria-live，空态说「无结果」', () => {
    const w = setup(makeGroups())
    const live = rootOf(w).querySelector('[data-testid="results-announce"]')!
    expect(live.getAttribute('aria-live')).toBe('polite')
    expect(live.textContent?.trim()).toBe('共 3 个结果')
  })

  it('零结果时播报「无结果」而不是「共 0 个结果」', () => {
    const w = setup([])
    const live = rootOf(w).querySelector('[data-testid="results-announce"]')!
    expect(live.textContent?.trim()).toBe('无结果')
  })
})
