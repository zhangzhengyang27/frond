// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ref } from 'vue'
import { flushPromises } from '@vue/test-utils'
import type { LinkPreview } from '@shared/linkPreview'
import type { ScoredEntry } from '@shared/search'
import { useLinkPreview, quicklinkUrlOf } from '../useLinkPreview'

/**
 * B3 预览取数段。钉三件事：
 * 1. 只给用户自建的 http(s) quicklink 抓（搜索兜底不是链接条目）；
 * 2. 上下键快速切换时，后发先至的旧响应不能盖住新选中项；
 * 3. 选中项不是链接时要清空，不能把上一条的卡片留在面板上。
 */

function preview(url: string, title = 'T'): LinkPreview {
  return {
    url,
    title,
    description: null,
    siteName: null,
    imagePath: null,
    status: 'ok',
    fetchedAt: Date.now()
  }
}

function entry(action: unknown): ScoredEntry {
  return { entry: { key: 'k', title: 't', action }, score: 1 } as unknown as ScoredEntry
}

type PreviewFn = (url: string) => Promise<LinkPreview>
let api: ReturnType<typeof vi.fn<PreviewFn>>
const originalApi = (window as unknown as { api?: unknown }).api

beforeEach(() => {
  api = vi.fn<PreviewFn>()
  ;(window as unknown as { api: unknown }).api = { launcher: { linkPreview: api } }
})

afterEach(() => {
  ;(window as unknown as { api: unknown }).api = originalApi
})

describe('quicklinkUrlOf', () => {
  it('只为 http(s) quicklink 返回 URL', () => {
    expect(quicklinkUrlOf(entry({ type: 'quicklink', id: 'a', url: 'https://a.com/x' }))).toBe(
      'https://a.com/x'
    )
    expect(quicklinkUrlOf(entry({ type: 'quicklink', id: 'b', url: 'ftp://a.com' }))).toBeNull()
    expect(quicklinkUrlOf(entry({ type: 'module', moduleId: 'm', path: '/p' }))).toBeNull()
    expect(quicklinkUrlOf(undefined)).toBeNull()
  })
})

describe('useLinkPreview', () => {
  it('选中链接后取预览，结束后清 loading', async () => {
    api.mockResolvedValue(preview('https://a.com'))
    const selected = ref<string | null>('https://a.com')
    const { linkPreview, linkPreviewLoading } = useLinkPreview(selected)

    await flushPromises()
    expect(api).toHaveBeenCalledWith('https://a.com')
    expect(linkPreview.value?.url).toBe('https://a.com')
    expect(linkPreviewLoading.value).toBe(false)
  })

  it('快速切换时旧响应不覆盖新选中项', async () => {
    let resolveOld: (v: LinkPreview) => void = () => {}
    api
      .mockImplementationOnce(
        () =>
          new Promise<LinkPreview>((resolve) => {
            resolveOld = resolve
          })
      )
      .mockImplementationOnce(() => Promise.resolve(preview('https://b.com')))

    const selected = ref<string | null>('https://a.com')
    const { linkPreview } = useLinkPreview(selected)
    selected.value = 'https://b.com'
    await flushPromises()
    expect(linkPreview.value?.url).toBe('https://b.com')

    // 旧请求此刻才回来——必须被守卫丢掉
    resolveOld(preview('https://a.com'))
    await flushPromises()
    expect(linkPreview.value?.url).toBe('https://b.com')
  })

  it('选中项变成非链接时清空预览', async () => {
    api.mockResolvedValue(preview('https://a.com'))
    const selected = ref<string | null>('https://a.com')
    const { linkPreview } = useLinkPreview(selected)
    await flushPromises()
    expect(linkPreview.value).not.toBeNull()

    selected.value = null
    await flushPromises()
    expect(linkPreview.value).toBeNull()
    expect(api).toHaveBeenCalledTimes(1)
  })
})
