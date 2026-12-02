import { nextTick, ref } from 'vue'
import { useDismissablePopup } from '@composables/useDismissablePopup'

/**
 * 片段编辑器 · 代码块标签（C3-4，2026-12-02 自 Editor.vue 抽出）
 *
 * 双击重命名 + 右键菜单（重命名/删除）。菜单关闭语义（B54）统一走
 * useDismissablePopup：Esc + 外点，不再手写 document click 监听。
 */
export interface SnippetTabMenuDeps {
  hasSnippet: () => boolean
  contentCount: () => number
  removeContent: (index: number) => void
}

export function useSnippetTabMenu(deps: SnippetTabMenuDeps) {
  const editingTabIndex = ref<number | null>(null)
  const showContextMenu = ref(false)
  const contextMenuPosition = ref({ x: 0, y: 0 })
  const contextMenuTabIndex = ref<number | null>(null)
  const tabMenuRef = ref<HTMLElement | null>(null)

  // 开始编辑标签
  function startEditTab(index: number): void {
    editingTabIndex.value = index
    void nextTick(() => {
      const input = document.querySelector(`.tab-label-input-${index}`) as HTMLInputElement | null
      if (input) {
        input.focus()
        input.select()
      }
    })
  }

  // 结束编辑标签
  function endEditTab(): void {
    editingTabIndex.value = null
  }

  // Tab 右键菜单关闭语义（B54）：Esc + 外点收口进 useDismissablePopup，
  // 手写 document click 监听机（B12 时代的手工清理）退役
  function closeTabMenu(): void {
    showContextMenu.value = false
  }
  useDismissablePopup(tabMenuRef, showContextMenu, closeTabMenu)

  // 显示 Tab 右键菜单
  function showTabContextMenu(event: MouseEvent, index: number): void {
    if (deps.contentCount() === 1) return // 只有一个标签时不显示删除选项

    contextMenuPosition.value = { x: event.clientX, y: event.clientY }
    contextMenuTabIndex.value = index
    showContextMenu.value = true
  }

  // 处理重命名标签
  function handleRenameTab(): void {
    if (contextMenuTabIndex.value !== null) {
      startEditTab(contextMenuTabIndex.value)
      showContextMenu.value = false
    }
  }

  // 处理删除标签
  function handleDeleteTab(): void {
    if (contextMenuTabIndex.value !== null && deps.hasSnippet()) {
      deps.removeContent(contextMenuTabIndex.value)
      showContextMenu.value = false
    }
  }

  return {
    editingTabIndex,
    showContextMenu,
    contextMenuPosition,
    contextMenuTabIndex,
    tabMenuRef,
    startEditTab,
    endEditTab,
    showTabContextMenu,
    handleRenameTab,
    handleDeleteTab
  }
}
