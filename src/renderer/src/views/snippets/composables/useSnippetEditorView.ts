import { ref, type Ref } from 'vue'
import type CodeMirror from 'codemirror'
import type { Snippet, SnippetContent } from '@preload/index.d'
import { enqueueContentsWrite, flushPendingContentWrites } from '@composables/useSnippetUpdate'

/**
 * 片段编辑器 · 视图与保存（C3-4，2026-12-02 自 Editor.vue 抽出）
 *
 * 预览互斥（代码/Markdown/JSON/截图/演示）、字号与主题、格式化、以及
 * 「切视图前先落盘」的 saveEditorContent 都在这里。切视图必须先 flush：
 * props 快照在 500ms 防抖窗口内是陈旧的。
 */
export interface SnippetEditorViewDeps {
  settings: { fontSize: number }
  isDark: Ref<boolean>
  snippet: () => Snippet | null
  selectedSnippetContent: () => SnippetContent | null | undefined
  getEditor: () => CodeMirror.Editor | null
  setValue: (value: string, programmatic?: boolean, preserveViewport?: boolean) => void
  addToUpdateContentQueue: (
    snippetId: string,
    contentId: string,
    data: Partial<SnippetContent>
  ) => void
  updateSnippet: (s: Snippet) => void
}

export function useSnippetEditorView(deps: SnippetEditorViewDeps) {
  const isShowCodePreview = ref(false)
  const isShowMarkdown = ref(false)
  const isShowJsonVisualizer = ref(false)
  const isShowCodeScreenshot = ref(false)
  const isShowMarkdownPresentation = ref(false)
  const allSnippets = ref<Snippet[]>([])

  // 增加字体大小
  function increaseFontSize(): void {
    if (deps.settings.fontSize < 24) {
      deps.settings.fontSize++
    }
  }

  // 减少字体大小
  function decreaseFontSize(): void {
    if (deps.settings.fontSize > 10) {
      deps.settings.fontSize--
    }
  }

  // 切换主题
  function toggleTheme(): void {
    deps.isDark.value = !deps.isDark.value
  }

  // 保存编辑器内容到 selectedSnippetContent
  async function saveEditorContent(): Promise<void> {
    const editor = deps.getEditor()
    const snippet = deps.snippet()
    const selected = deps.selectedSnippetContent()
    if (!editor || !snippet?.id || !selected) return
    await flushPendingContentWrites(snippet.id)

    const currentValue = editor.getValue()
    const contentValue = selected.value || ''

    // 如果内容有变化，立即保存
    if (currentValue === contentValue) return

    // 创建干净的、可序列化的内容数组（当前编辑项替换为新值）
    const updatedContents = snippet.contents.map((c) => {
      if (c.id === selected.id) {
        return {
          id: c.id,
          label: c.label,
          value: currentValue,
          language: c.language,
          contentType: c.contentType
        }
      }
      return {
        id: c.id,
        label: c.label,
        value: c.value,
        language: c.language,
        contentType: c.contentType
      }
    })

    // 批4：走与防抖 flush 同一条按 snippetId 串行的写入链，await 服务端新对象再 emit——
    // 旧实现先 emit 本地拼的旧 updatedAt 对象、真值被丢弃，列表顺序因此陈旧
    const updated = await enqueueContentsWrite(snippet.id, updatedContents)
    if (updated) deps.updateSnippet(updated)
  }

  // 切换代码预览
  function toggleCodePreview(): void {
    isShowCodePreview.value = !isShowCodePreview.value
    isShowMarkdown.value = false
    isShowJsonVisualizer.value = false
    isShowCodeScreenshot.value = false
  }

  // 切换 Markdown 预览
  async function toggleMarkdown(): Promise<void> {
    // B56-11：切走前先落盘（同 toggleCodePreview）
    await saveEditorContent()
    isShowMarkdown.value = !isShowMarkdown.value
    isShowCodePreview.value = false
    isShowJsonVisualizer.value = false
    isShowCodeScreenshot.value = false
  }

  // 切换 JSON 可视化
  async function toggleJsonVisualizer(): Promise<void> {
    // 在切换视图前先保存编辑器内容
    await saveEditorContent()
    isShowJsonVisualizer.value = !isShowJsonVisualizer.value
    isShowCodePreview.value = false
    isShowMarkdown.value = false
    isShowCodeScreenshot.value = false
  }

  // 切换代码截图
  async function toggleCodeScreenshot(): Promise<void> {
    // 在切换视图前先保存编辑器内容
    await saveEditorContent()
    isShowCodeScreenshot.value = !isShowCodeScreenshot.value
    isShowCodePreview.value = false
    isShowMarkdown.value = false
    isShowJsonVisualizer.value = false
  }

  // 加载所有代码片段
  async function loadAllSnippets(): Promise<void> {
    try {
      allSnippets.value = await window.api.snippet.getSnippets({ isDeleted: false })
    } catch (error) {
      console.error('加载代码片段失败:', error)
    }
  }

  // 切换 Markdown 演示模式
  async function toggleMarkdownPresentation(): Promise<void> {
    if (!isShowMarkdownPresentation.value) {
      await loadAllSnippets()
    }
    isShowMarkdownPresentation.value = !isShowMarkdownPresentation.value
    isShowCodePreview.value = false
    isShowMarkdown.value = false
    isShowJsonVisualizer.value = false
    isShowCodeScreenshot.value = false
  }

  // 处理演示模式中选择代码片段
  function handleSelectSnippet(snippetId: string): void {
    const snippet = allSnippets.value.find((s) => s.id === snippetId)
    if (snippet) {
      deps.updateSnippet(snippet)
    }
  }

  // 格式化代码
  async function formatCode(): Promise<void> {
    const editor = deps.getEditor()
    const selected = deps.selectedSnippetContent()
    const snippet = deps.snippet()
    if (!editor || !selected || !snippet) return

    // B56-1 同族：props 快照在 500ms 防抖窗口内是陈旧的——先落盘在飞输入，
    // 再取编辑器实时值参与格式化，否则会把刚键入的字符用旧内容格式化结果顶掉
    await flushPendingContentWrites(snippet.id)

    const availableLang = [
      'css',
      'html',
      'javascript',
      'json',
      'json5',
      'typescript',
      'scss',
      'yaml',
      'markdown',
      'xml'
    ]

    if (!availableLang.includes(selected.language)) {
      return
    }

    const lang = selected.language
    const value = editor.getValue()

    if (!value.trim()) return

    // 映射语言到 Prettier parser
    const parserMap: Record<string, string> = {
      javascript: 'babel',
      typescript: 'typescript',
      json: 'json',
      json5: 'json5',
      html: 'html',
      css: 'css',
      scss: 'scss',
      yaml: 'yaml',
      markdown: 'markdown',
      xml: 'html' // XML 使用 HTML parser
    }

    const parser = parserMap[lang] || lang

    try {
      const formatted = await window.api.prettier.format(value, parser)
      if (formatted && formatted !== value) {
        deps.setValue(formatted, false)
        // 更新内容
        deps.addToUpdateContentQueue(snippet.id, selected.id, {
          label: selected.label,
          value: formatted,
          language: selected.language
        })
      }
    } catch (error) {
      console.error('格式化失败:', error)
    }
  }

  return {
    isShowCodePreview,
    isShowMarkdown,
    isShowJsonVisualizer,
    isShowCodeScreenshot,
    isShowMarkdownPresentation,
    allSnippets,
    increaseFontSize,
    decreaseFontSize,
    toggleTheme,
    toggleCodePreview,
    toggleMarkdown,
    toggleJsonVisualizer,
    toggleCodeScreenshot,
    toggleMarkdownPresentation,
    handleSelectSnippet,
    formatCode,
    saveEditorContent
  }
}
