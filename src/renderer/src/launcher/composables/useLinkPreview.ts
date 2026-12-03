/**
 * B3 链接预览：选中项变成一条 URL 时才去取（用户决策：不在输入时预抓）。
 *
 * 单独成 composable 有两个理由：一是 LauncherApp 顶着 1000 行体量棘轮，
 * 二是这里的**竞态**值得单独钉测——快速上下键时后发的请求可能先回来，
 * 旧结果绝不能盖住新选中项。
 */
import { ref, watch, type Ref } from 'vue'
import type { LinkPreview } from '@shared/linkPreview'
import type { ScoredEntry } from '@shared/search'

/** 只有用户自建的 quicklink 才值得预览；搜索兜底/别的动作类型一律不抓 */
export function quicklinkUrlOf(item: ScoredEntry | undefined): string | null {
  if (!item) return null
  const action = item.entry.action
  if (action.type !== 'quicklink') return null
  const url = action.url.trim()
  return url.startsWith('http://') || url.startsWith('https://') ? url : null
}

export function useLinkPreview(selectedUrl: Ref<string | null>): {
  linkPreview: Ref<LinkPreview | null>
  linkPreviewLoading: Ref<boolean>
  reload: () => Promise<void>
} {
  const linkPreview = ref<LinkPreview | null>(null)
  const linkPreviewLoading = ref(false)
  let seq = 0

  async function load(url: string | null): Promise<void> {
    const token = ++seq
    if (!url) {
      linkPreview.value = null
      linkPreviewLoading.value = false
      return
    }
    // 已经有同 URL 的缓存结果时不闪加载态（上下键来回划也稳）
    if (linkPreview.value?.url !== url) {
      linkPreview.value = null
      linkPreviewLoading.value = true
    }
    try {
      const got = await window.api.launcher.linkPreview(url)
      if (token !== seq) return
      linkPreview.value = got
    } catch {
      if (token !== seq) return
      linkPreview.value = null
    } finally {
      if (token === seq) linkPreviewLoading.value = false
    }
  }

  watch(selectedUrl, (url) => void load(url), { immediate: true })

  return { linkPreview, linkPreviewLoading, reload: () => load(selectedUrl.value) }
}

/** 给模板用的「有没有东西可显示」判断（error 也算：要告诉用户抓不到，而不是空白） */
export function hasPreviewContent(preview: LinkPreview | null): boolean {
  return Boolean(
    preview && (preview.title || preview.description || preview.siteName || preview.imagePath)
  )
}
