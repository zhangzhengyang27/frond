import type { Ref } from 'vue'
import type CodeMirror from 'codemirror'

/**
 * 片段编辑器 · 搜索高亮（C3-4，2026-12-02 自 Editor.vue 抽出）
 *
 * CodeMirror 的 overlay 只作用于当前实例；重建编辑器时旧 overlay 会随旧 DOM 消失，
 * 这里保留一次引用以便 clear 时能先移除。
 */
export interface SnippetCodeSearchDeps {
  getEditor: () => CodeMirror.Editor | null
  searchQuery: Ref<string>
  isFocusedSearch: Ref<boolean>
}

export function useSnippetCodeSearch(deps: SnippetCodeSearchDeps) {
  let currentSearchOverlay: CodeMirror.Mode<unknown> | null = null

  // 创建搜索叠加层
  function createSearchOverlay(query: string): CodeMirror.Mode<unknown> | null {
    if (!query) return null

    let regexp: RegExp

    try {
      regexp = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')
    } catch {
      return null
    }

    return {
      token: (stream: CodeMirror.StringStream) => {
        regexp.lastIndex = stream.pos
        const match = regexp.exec(stream.string)
        if (match && match.index === stream.pos) {
          stream.pos += match[0].length
          return 'searching'
        } else if (match) {
          stream.pos = match.index
        } else {
          stream.skipToEnd()
        }
        return null
      }
    } as CodeMirror.Mode<unknown>
  }

  // 更新搜索叠加层
  function updateSearchOverlay(): void {
    const editor = deps.getEditor()
    if (!editor) return

    if (currentSearchOverlay) {
      editor.removeOverlay(currentSearchOverlay)
      currentSearchOverlay = null
    }

    if (deps.searchQuery.value) {
      currentSearchOverlay = createSearchOverlay(deps.searchQuery.value)
      if (currentSearchOverlay) {
        editor.addOverlay(currentSearchOverlay)

        // 滚动到第一个匹配项。
        // getSearchCursor 来自 addon/search/searchcursor（运行期由编辑器侧加载），
        // @types/codemirror 的核心 Editor 上没有它；eslint 的 type-aware 解析在
        // monorepo 下拿不到 addon 声明，这里用结构化类型收窄一次。
        const searchable = editor as unknown as {
          getSearchCursor: (
            query: string,
            start: { line: number; ch: number },
            caseFold: boolean
          ) => { findNext: () => boolean; from: () => { line: number; ch: number } }
        }
        const cursor = searchable.getSearchCursor(deps.searchQuery.value, { line: 0, ch: 0 }, true)
        if (cursor.findNext()) {
          editor.scrollIntoView(cursor.from(), 50)
        }
      }
    }
  }

  // 清除搜索
  function clearSearch(): void {
    deps.searchQuery.value = ''
    deps.isFocusedSearch.value = false
    const editor = deps.getEditor()
    if (currentSearchOverlay && editor) {
      editor.removeOverlay(currentSearchOverlay)
      currentSearchOverlay = null
    }
  }

  return { updateSearchOverlay, clearSearch }
}
