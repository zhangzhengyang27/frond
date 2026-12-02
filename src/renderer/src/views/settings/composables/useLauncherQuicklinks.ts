import { ref } from 'vue'
import type { useToast } from '@composables/useToast'

/**
 * 设置 · 启动器快捷链接编辑（C3-5，2026-12-02 自 LauncherManagePanel.vue 抽出）
 *
 * 保存前过滤：name 非空且 url 必须是 http(s)://，避免把半成品写进配置。
 */
export interface QuicklinkItem {
  id: string
  name: string
  url: string
}

export function useLauncherQuicklinks(deps: { toast: ReturnType<typeof useToast> }) {
  const quicklinks = ref<QuicklinkItem[]>([])
  const qlSaving = ref(false)

  async function refreshQuicklinks(): Promise<void> {
    try {
      quicklinks.value = await window.api.launcher.quicklinksList()
    } catch {
      /* 读取失败保持空 */
    }
  }

  function addQuicklink(): void {
    quicklinks.value.push({
      id: `ql-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: '',
      url: 'https://'
    })
  }

  async function removeQuicklink(link: QuicklinkItem): Promise<void> {
    quicklinks.value = quicklinks.value.filter((l) => l.id !== link.id)
    await saveQuicklinks()
  }

  async function saveQuicklinks(): Promise<void> {
    qlSaving.value = true
    try {
      const items = quicklinks.value
        .filter((l) => l.name.trim() && /^https?:\/\//.test(l.url.trim()))
        .map((l) => ({ id: l.id, name: l.name.trim(), url: l.url.trim() }))
      await window.api.launcher.quicklinksSave(items)
      quicklinks.value = items
      deps.toast.success('快捷链接已保存')
    } catch {
      deps.toast.error('保存失败')
    } finally {
      qlSaving.value = false
    }
  }

  return {
    quicklinks,
    qlSaving,
    refreshQuicklinks,
    addQuicklink,
    removeQuicklink,
    saveQuicklinks
  }
}
