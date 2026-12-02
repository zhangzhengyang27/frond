<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Snippet, SnippetContent, Tag } from '@preload/index.d'
import CodeMirror from 'codemirror'
import { useDark, useCssVar } from '@vueuse/core'
import { useEditor } from '@composables/useEditor'
import { confirm } from '@composables/useConfirm'
import { useSnippetMeta } from '../composables/useSnippetMeta'
import { useSnippetCodeSearch } from '../composables/useSnippetCodeSearch'
import { useSnippetEditorView } from '../composables/useSnippetEditorView'
import { useSnippetTabMenu } from '../composables/useSnippetTabMenu'
import {
  useSnippetUpdate,
  enqueueContentsWrite,
  flushPendingContentWrites,
  flushAllPendingContentWrites,
  onSnippetSynced
} from '@composables/useSnippetUpdate'
import TagInput from '@components/TagInput.vue'
import SnippetHeader from './SnippetHeader.vue'
import SnippetEditorToolbar from './SnippetEditorToolbar.vue'
import SnippetContentTabs from './SnippetContentTabs.vue'
import SnippetSearchBar from './SnippetSearchBar.vue'
import './editorCodeMirror.css'
import CodePreview from '@components/CodePreview.vue'
import MarkdownPreview from '@components/MarkdownPreview.vue'
import JsonVisualizer from '@components/JsonVisualizer.vue'
import CodeScreenshot from '@components/CodeScreenshot.vue'
import MarkdownPresentation from '@components/MarkdownPresentation.vue'
import AppIcon from '@components/AppIcon.vue'
import USelect from '@components/ui/USelect.vue'
import UTooltip from '@components/ui/UTooltip.vue'
import 'codemirror/addon/edit/closebrackets'
import 'codemirror/addon/edit/matchbrackets'
import 'codemirror/addon/selection/active-line'
import 'codemirror/addon/scroll/simplescrollbars'
import 'codemirror/addon/scroll/simplescrollbars.css'
import 'codemirror/addon/search/search'
import 'codemirror/addon/search/searchcursor'
import 'codemirror/lib/codemirror.css'
import 'codemirror/theme/neo.css'
import 'codemirror/theme/oceanic-next.css'
import 'codemirror/mode/javascript/javascript'
import 'codemirror/mode/python/python'
import 'codemirror/mode/htmlmixed/htmlmixed'
import 'codemirror/mode/css/css'
import 'codemirror/mode/xml/xml'
import 'codemirror/mode/markdown/markdown'
import 'codemirror/mode/sql/sql'
import 'codemirror/mode/shell/shell'
import 'codemirror/mode/yaml/yaml'
// B58 批C：语言清单扩充（clike 覆盖 java/c/cpp/kotlin）
import 'codemirror/mode/clike/clike'
import 'codemirror/mode/go/go'
import 'codemirror/mode/rust/rust'
import 'codemirror/mode/swift/swift'
import 'codemirror/mode/ruby/ruby'
import 'codemirror/mode/php/php'
import { SNIPPET_LANGUAGES } from '@shared/snippetLanguages'

interface Props {
  snippet?: Snippet | null
}

interface Emits {
  (e: 'update:snippet', value: Snippet | null): void
  (e: 'snippetDeleted', id: string): void
}

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

const { cursorPosition, settings } = useEditor()
const { addToUpdateContentQueue } = useSnippetUpdate()


// B56-1 编辑真相回流：flush/结构写落库后把 DB 返回的新对象同步回父级 props——
// 此前 props 永远陈旧（切 tab 旧值回填丢输入、结构操作 payload 携带旧值回滚已落库编辑）
const offSnippetSynced = onSnippetSynced((synced) => {
  if (props.snippet?.id !== synced.id) return
  // B56-1 终版守卫：仅当「编辑器实时值 ≠ ack 回流值」（flush 快照后用户又键入）
  // 才跳过本次同步——待写队列的下一次 flush 会带上最新值再收敛。
  // 注意不能用「队列有条目」判定：switchContent 的 flush 里条目在广播后才出队，
  // 误判会吞掉切 tab 的同步（实测踩坑）。
  const idx = currentContentIndex.value
  const syncedVal = synced.contents[idx]?.value ?? ''
  const live = editor?.getValue()
  if (selectedSnippetContent.value && live != null && live !== syncedVal) return
  emit('update:snippet', synced)
})
// B56-6：丢编辑窗口收敛——卸载（切路由）、窗口失焦、隐藏（Cmd+H/切屏）都先落盘。
// 写链在模块层，组件卸载后 IPC 照常完成
const flushCurrent = (): void => {
  if (props.snippet?.id) void flushPendingContentWrites(props.snippet.id)
}
const onWindowBlur = (): void => {
  void flushAllPendingContentWrites()
}
const onVisibilityChange = (): void => {
  if (document.visibilityState === 'hidden') void flushAllPendingContentWrites()
}
window.addEventListener('blur', onWindowBlur)
document.addEventListener('visibilitychange', onVisibilityChange)
onBeforeUnmount(() => {
  offSnippetSynced()
  window.removeEventListener('blur', onWindowBlur)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  flushCurrent()
})

const isDark = useDark()
const fontSize = useCssVar('--editor-font-size', document.body, {
  initialValue: `${settings.fontSize}px`
})

const {
  isShowDescription,
  snippetTags,
  allTags,
  triggerConflict,
  toggleFavorite,
  updateName,
  updateDescription,
  updateTrigger,
  checkTriggerConflict,
  onTriggerInput,
  onTriggerChange,
  trashSnippet,
  updateTags,
  createTagAndAttach,
  loadTags
} = useSnippetMeta({
  snippet: () => props.snippet ?? null,
  updateSnippet: (s) => emit('update:snippet', s),
  deleted: (id) => emit('snippetDeleted', id)
})

const currentContentIndex = ref(0)
const lastLoadedSnippetId = ref<string | null>(null)
const isProgrammaticChange = ref(false)
const searchQuery = ref('')
const isFocusedSearch = ref(false)
const { updateSearchOverlay, clearSearch } = useSnippetCodeSearch({
  getEditor: () => editor,
  searchQuery,
  isFocusedSearch
})
const searchBarRef = ref<InstanceType<typeof SnippetSearchBar> | null>(null)

const {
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
} = useSnippetTabMenu({
  hasSnippet: () => !!props.snippet,
  contentCount: () => props.snippet?.contents.length ?? 0,
  removeContent: (index) => void removeContent(index)
})

let editor: CodeMirror.Editor | null = null
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const editorRef = ref<HTMLDivElement | null>(null)

const selectedSnippetContent = computed(() => {
  if (!props.snippet?.contents || props.snippet.contents.length === 0) {
    return null
  }
  return props.snippet.contents[currentContentIndex.value] || props.snippet.contents[0]
})

const isEmpty = computed(() => {
  return !props.snippet
})

const isShowEditor = computed(() => {
  return !isEmpty.value && props.snippet !== undefined
})

const hasPreviewContent = computed(() => {
  if (!props.snippet?.contents) return false
  return props.snippet.contents.some(
    (content) =>
      content.language === 'html' || content.language === 'css' || content.language === 'javascript'
  )
})

const hasMarkdownContent = computed(() => {
  return selectedSnippetContent.value?.language === 'markdown'
})

const hasJsonContent = computed(() => {
  return selectedSnippetContent.value?.language === 'json'
})

const {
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
} = useSnippetEditorView({
  settings,
  isDark,
  snippet: () => props.snippet ?? null,
  selectedSnippetContent: () => selectedSnippetContent.value,
  getEditor: () => editor,
  setValue,
  addToUpdateContentQueue,
  updateSnippet: (s) => emit('update:snippet', s)
})

// 获取语言模式映射（CodeMirror 模式名称）
function getLanguageMode(language: string): string {
  // CodeMirror 模式映射
  const modeMap: Record<string, string> = {
    javascript: 'javascript',
    typescript: 'javascript', // TypeScript 使用 JavaScript 模式
    python: 'python',
    java: 'text/x-java', // clike
    go: 'go',
    rust: 'rust',
    c: 'text/x-csrc', // clike
    cpp: 'text/x-c++src', // clike
    kotlin: 'text/x-kotlin', // clike
    swift: 'swift',
    ruby: 'ruby',
    php: 'php',
    html: 'htmlmixed', // HTML 需要使用 htmlmixed 模式
    css: 'css',
    scss: 'css',
    json: 'application/json', // JSON 模式在 CodeMirror 中使用 application/json
    markdown: 'markdown',
    yaml: 'yaml',
    sql: 'sql',
    xml: 'xml',
    bash: 'shell',
    shell: 'shell',
    plaintext: 'null', // 无语法高亮
    plain_text: 'null'
  }

  return modeMap[language] || modeMap[language.toLowerCase()] || 'null'
}

// 编辑器语言下拉选项（供 USelect 使用；与 getLanguageMode 支持的模式保持一致）
const languageOptions = SNIPPET_LANGUAGES

function getCursorPosition(): void {
  if (!editor) return
  const { line, ch } = editor.getCursor()
  cursorPosition.row = line
  cursorPosition.column = ch
}

async function init(): Promise<void> {
  const el = editorRef.value
  if (!el) return

  // 如果编辑器已存在，先清理
  if (editor) {
    const wrapper = editor.getWrapperElement()
    wrapper.remove()
    editor = null
  }

  // 确保容器可见且有尺寸
  if (el.offsetWidth === 0 || el.offsetHeight === 0) {
    // 如果容器还没有尺寸，等待一下再初始化
    await nextTick()
    const retryEl = editorRef.value
    if (!retryEl || retryEl.offsetWidth === 0 || retryEl.offsetHeight === 0) {
      // 如果还是没有尺寸，延迟初始化
      setTimeout(() => {
        void init()
      }, 100)
      return
    }
  }

  editor = CodeMirror(el, {
    value: selectedSnippetContent.value?.value || '',
    mode: getLanguageMode(selectedSnippetContent.value?.language || 'plaintext'),
    theme: isDark.value ? 'oceanic-next' : 'neo',
    lineWrapping: settings.wrap,
    lineNumbers: true,
    tabSize: settings.tabSize,
    autoCloseBrackets: true,
    matchBrackets: settings.matchBrackets,
    styleActiveLine: settings.highlightLine,
    scrollbarStyle: 'null',
    readOnly: false
  })

  // 确保编辑器可以接收输入
  void nextTick(() => {
    if (editor) {
      editor.refresh()
      // 不自动聚焦，让用户点击时自然聚焦
    }
  })

  editor.on('change', (e) => {
    // 如果是程序性更改，跳过
    if (isProgrammaticChange.value) return

    // 只有在有 snippet 和 content 时才保存
    if (props.snippet?.id && selectedSnippetContent.value) {
      const updatedValue = e.getValue()
      // 字符串直比：相等说明无变化，直接跳过（避免每次键入两次全文 JSON.stringify）
      if (selectedSnippetContent.value.value === updatedValue) return

      addToUpdateContentQueue(props.snippet.id, selectedSnippetContent.value.id, {
        label: selectedSnippetContent.value.label,
        value: updatedValue,
        language: selectedSnippetContent.value.language
      })
    }
  })

  editor.on('cursorActivity', getCursorPosition)

  // 添加搜索和格式化快捷键
  editor.setOption('extraKeys', {
    'Cmd-F': () => {
      isFocusedSearch.value = true
      void nextTick(() => {
        searchBarRef.value?.focus()
      })
    },
    'Ctrl-F': () => {
      isFocusedSearch.value = true
      void nextTick(() => {
        searchBarRef.value?.focus()
      })
    },
    'Cmd-Shift-F': () => {
      void formatCode()
    },
    'Ctrl-Shift-F': () => {
      void formatCode()
    },
    'Cmd-Alt-F': () => {
      void formatCode()
    },
    'Ctrl-Alt-F': () => {
      void formatCode()
    }
  })
}

// 监听 selectedSnippetContent 变化，更新编辑器内容
watch(selectedSnippetContent, (v, oldV) => {
  if (!editor) return
  void nextTick(() => {
    const isNewValue = v?.id !== oldV?.id
    // B56-1 终版守卫：同 content 的回填一律以编辑器实时值为准——
    // 回流/结构写的 props 同步与 index 切换存在竞态，陈旧空值会把正在编辑的
    // 内容顶掉。编辑器非空且与 props 不同 → 差异重新入队（实时值就是真相），
    // flush 落库后经 onSnippetSynced 再次同步，界面与 DB 收敛一致。
    if (!isNewValue) {
      const live = editor?.getValue() ?? ''
      if (live && live !== (v?.value || '')) {
        if (props.snippet?.id && v?.id) {
          addToUpdateContentQueue(props.snippet.id, v.id, {
            label: v.label,
            value: live,
            language: v.language
          })
        }
        return
      }
    }
    setValue(v?.value || '', true, !isNewValue)
    if (searchQuery.value) {
      updateSearchOverlay()
    }
  })
})

// 监听 selectedSnippetContent 变化，更新语言模式
watch(selectedSnippetContent, (v) => {
  if (!editor) return
  void nextTick(() => {
    if (!v) return
    setLanguage(v.language)
  })
})

// 监听搜索查询变化
watch(searchQuery, () => {
  if (!editor) return
  void nextTick(() => {
    updateSearchOverlay()
  })
})

// 监听主题变化
watch(isDark, (v) => {
  if (!editor) return
  if (v) {
    editor.setOption('theme', 'oceanic-next')
  } else {
    editor.setOption('theme', 'neo')
  }
})

// 监听字体大小变化
watch(
  () => settings.fontSize,
  () => {
    if (!editor) return
    fontSize.value = `${settings.fontSize}px`
    void nextTick(() => {
      editor?.refresh()
    })
  }
)

function setValue(value: string, programmatic = true, preserveViewport = true): void {
  if (!editor) return

  const current = editor.getValue()
  if (current === value) return

  const cursor = preserveViewport ? editor.getCursor() : null
  const { left, top } = preserveViewport ? editor.getScrollInfo() : { left: 0, top: 0 }

  isProgrammaticChange.value = programmatic
  editor.setValue(value)
  isProgrammaticChange.value = false

  if (preserveViewport) {
    if (cursor) editor.setCursor(cursor)
    editor.scrollTo(left, top)
  } else {
    editor.setCursor({ line: 0, ch: 0 })
    editor.scrollTo(0, 0)
  }
}

function setLanguage(language: string): void {
  if (!editor) return
  editor.setOption('mode', getLanguageMode(language))
}

// 监听代码片段变化
watch(
  () => props.snippet?.id,
  (newSnippetId, oldSnippetId) => {
    if (
      newSnippetId &&
      newSnippetId !== oldSnippetId &&
      newSnippetId !== lastLoadedSnippetId.value
    ) {
      currentContentIndex.value = 0
      lastLoadedSnippetId.value = newSnippetId
      editingTabIndex.value = null
      triggerConflict.value = null
      if (props.snippet && !props.snippet.description) {
        isShowDescription.value = false
      }
      void loadTags()
      void nextTick(() => {
        if (editor && selectedSnippetContent.value) {
          setValue(selectedSnippetContent.value.value || '', true, false)
          setLanguage(selectedSnippetContent.value.language)
        }
      })
    } else if (!newSnippetId) {
      lastLoadedSnippetId.value = null
      editingTabIndex.value = null
      isShowDescription.value = false
      snippetTags.value = []
      allTags.value = []
    }
  },
  { immediate: true }
)

// 监听标签变化
watch(
  () => props.snippet?.tagIds,
  () => {
    void loadTags()
  }
)

// 监听代码片段切换时清除搜索
watch(
  () => props.snippet?.id,
  () => {
    if (searchQuery.value) {
      clearSearch()
    }
  }
)

// 切换代码块
async function switchContent(index: number): Promise<void> {
  if (!props.snippet || index < 0 || index >= props.snippet.contents.length) return

  // 切 tab 前先落盘并同步真值：否则下方回填走陈旧 props，输入凭空消失
  await flushPendingContentWrites(props.snippet.id)

  currentContentIndex.value = index

  // 确保编辑器内容同步更新
  void nextTick(() => {
    if (editor && selectedSnippetContent.value) {
      setValue(selectedSnippetContent.value.value || '', true, false)
      setLanguage(selectedSnippetContent.value.language)
      // 清除搜索
      if (searchQuery.value) {
        clearSearch()
      }
    }
  })
}

// 添加代码块
async function addContent(): Promise<void> {
  if (!props.snippet) return
  await flushPendingContentWrites(props.snippet.id)
  try {
    const lastContentIndex = props.snippet.contents.length
    const newContent: SnippetContent = {
      id: '',
      label: `代码 ${lastContentIndex + 1}`,
      value: '',
      language: 'plaintext'
    }

    // 与防抖 flush 共用同一条写入链（enqueueContentsWrite 内做序列化深拷贝）
    const updated = await enqueueContentsWrite(props.snippet.id, [
      ...props.snippet.contents,
      newContent
    ])

    if (updated) {
      currentContentIndex.value = updated.contents.length - 1

      // 确保编辑器内容同步更新
      void nextTick(() => {
        if (editor && selectedSnippetContent.value) {
          setValue(selectedSnippetContent.value.value || '', true, false)
          setLanguage(selectedSnippetContent.value.language)
        }
      })

      emit('update:snippet', updated)
    }
  } catch (error) {
    console.error('添加代码块失败:', error)
  }
}

// 删除代码块
async function removeContent(index: number): Promise<void> {
  if (!props.snippet || props.snippet.contents.length <= 1) return
  // B56-11：正在重命名的 tab 被删——先退编辑态，否则重命名框错位到隔壁 tab
  if (editingTabIndex.value === index) editingTabIndex.value = null
  // B56-11：tab 删除不可恢复（contents 无回收站），二次确认
  const target = props.snippet.contents[index]
  const ok = await confirm({
    title: `删除代码块「${target?.label || `#${index + 1}`}」？`,
    message: '该代码块内容将一并删除，此操作不可恢复。',
    confirmText: '删除',
    danger: true
  })
  if (!ok) return
  await flushPendingContentWrites(props.snippet.id)
  try {
    const newContents = props.snippet.contents.filter((_, i) => i !== index)

    // contents 均为纯对象，ipcRenderer.invoke 走结构化克隆，无需手动 JSON 深拷贝
    const updated = await enqueueContentsWrite(props.snippet.id, newContents)

    if (updated) {
      // 调整当前索引
      if (currentContentIndex.value >= updated.contents.length) {
        currentContentIndex.value = updated.contents.length - 1
      } else if (currentContentIndex.value > index) {
        // 如果删除的是当前之前的代码块，索引需要减1
        currentContentIndex.value--
      }

      // 确保编辑器内容同步更新
      void nextTick(() => {
        if (editor && selectedSnippetContent.value) {
          setValue(selectedSnippetContent.value.value || '', true, false)
          setLanguage(selectedSnippetContent.value.language)
        }
      })

      emit('update:snippet', updated)
    }
  } catch (error) {
    console.error('删除代码块失败:', error)
  }
}

// 更新标签名称
async function updateContentLabel(index: number, label: string): Promise<void> {
  if (!props.snippet || !selectedSnippetContent.value) return
  await flushPendingContentWrites(props.snippet.id)
  try {
    const newContents = props.snippet.contents.map((c, i) => (i === index ? { ...c, label } : c))
    // contents 均为纯对象，ipcRenderer.invoke 走结构化克隆，无需手动 JSON 深拷贝
    const updated = await enqueueContentsWrite(props.snippet.id, newContents)

    if (updated) {
      emit('update:snippet', updated)
    }
  } catch (error) {
    console.error('更新标签失败:', error)
  }
}

// 更新语言
async function updateLanguage(language: string): Promise<void> {
  if (!props.snippet || !selectedSnippetContent.value) return
  await flushPendingContentWrites(props.snippet.id)

  // 获取编辑器当前的值，确保不会丢失用户正在编辑的内容
  const currentEditorValue = editor?.getValue() || selectedSnippetContent.value.value || ''

  try {
    const newContents = props.snippet.contents.map((c) =>
      c.id === selectedSnippetContent.value!.id ? { ...c, language, value: currentEditorValue } : c
    )
    // contents 均为纯对象，ipcRenderer.invoke 走结构化克隆，无需手动 JSON 深拷贝
    const updated = await enqueueContentsWrite(props.snippet.id, newContents)

    if (updated) {
      emit('update:snippet', updated)
      // 确保编辑器内容与更新后的内容同步
      void nextTick(() => {
        if (editor && selectedSnippetContent.value) {
          const updatedContent = updated.contents.find(
            (c) => c.id === selectedSnippetContent.value!.id
          )
          if (updatedContent && editor.getValue() !== updatedContent.value) {
            setValue(updatedContent.value, true, true)
          }
          setLanguage(language)
        }
      })
    }
  } catch (error) {
    console.error('更新语言失败:', error)
  }
}

// 更新内容类型（纯文本 / 富文本 HTML）：富文本片段在全局扩展时走
// 剪贴板 text/html 双格式粘贴，保留排版（邮件/文档/聊天可用）
async function updateContentType(contentType: 'text' | 'rich'): Promise<void> {
  if (!props.snippet || !selectedSnippetContent.value) return
  await flushPendingContentWrites(props.snippet.id)
  const content = selectedSnippetContent.value
  if ((content.contentType ?? 'text') === contentType) return

  const currentEditorValue = editor?.getValue() || content.value || ''
  // rich 用 html 语法编辑源码；切回 text 时若是 html 还原为 plaintext
  const language =
    contentType === 'rich' ? 'html' : content.language === 'html' ? 'plaintext' : content.language

  try {
    const newContents = props.snippet.contents.map((c) =>
      c.id === content.id ? { ...c, contentType, language, value: currentEditorValue } : c
    )
    const updated = await enqueueContentsWrite(props.snippet.id, newContents)
    if (updated) {
      emit('update:snippet', updated)
      void nextTick(() => {
        setLanguage(language)
      })
    }
  } catch (error) {
    console.error('更新内容类型失败:', error)
  }
}

// 复制代码
async function copyCode(): Promise<void> {
  if (!selectedSnippetContent.value || !props.snippet) return
  try {
    // B56-1：先落盘再复制；编辑器可见时优先取实时值（防抖窗口内的最新输入）
    await flushPendingContentWrites(props.snippet.id)
    const live =
      editor && isEditorVisible.value ? editor.getValue() : selectedSnippetContent.value.value
    await navigator.clipboard.writeText(live || selectedSnippetContent.value.value)
  } catch (error) {
    console.error('复制失败:', error)
  }
}

// 计算编辑器是否应该显示
const isEditorVisible = computed(() => {
  return (
    !isShowCodePreview.value &&
    !isShowMarkdown.value &&
    !isShowJsonVisualizer.value &&
    !isShowCodeScreenshot.value &&
    selectedSnippetContent.value !== null
  )
})

// 监听编辑器可见性变化，确保编辑器正确初始化
watch(isEditorVisible, (visible) => {
  if (visible) {
    // 当编辑器应该显示时，确保编辑器已初始化
    void nextTick(() => {
      if (!editorRef.value) return

      // 检查编辑器实例是否存在且有效
      const editorExists = editor && editor.getWrapperElement()?.parentNode === editorRef.value

      if (!editorExists && selectedSnippetContent.value) {
        // 编辑器不存在或无效，重新初始化
        void init()
      } else if (editor && selectedSnippetContent.value) {
        // 编辑器已存在，确保内容是最新的
        const currentValue = editor.getValue()
        const expectedValue = selectedSnippetContent.value.value || ''
        if (currentValue !== expectedValue) {
          setValue(expectedValue, true, true)
        }
        // 刷新编辑器以确保正确显示和可编辑
        editor.refresh()
        // 确保编辑器不是只读状态
        editor.setOption('readOnly', false)
      }
    })
  }
})

onMounted(() => {
  void nextTick(() => {
    void init()
    if (props.snippet) {
      void loadTags()
    }
  })
})
</script>

<template>
  <!-- Markdown 演示模式（全屏显示） -->
  <MarkdownPresentation
    v-if="isShowMarkdownPresentation"
    :current-snippet="snippet || null"
    :all-snippets="allSnippets"
    @close="isShowMarkdownPresentation = false"
    @select-snippet="handleSelectSnippet"
  />

  <div v-else class="flex h-full flex-col overflow-hidden bg-surface-1">
    <div
      v-if="isEmpty || !isShowEditor"
      class="flex flex-1 items-center justify-center bg-surface-0"
    >
      <div class="text-center text-fg-muted">
        <AppIcon icon="ri-file-code-line" :size="56" class="mb-3 opacity-30" />
        <p class="m-0 text-sm">选择一个代码片段查看详情</p>
      </div>
    </div>

    <div v-else data-editor class="flex h-full flex-col">
      <SnippetHeader
        :snippet="snippet ?? null"
        :show-description="isShowDescription"
        :trigger-conflict="triggerConflict"
        :tags="snippetTags"
        :all-tags="allTags"
        @update:name="updateName"
        @update:description="updateDescription"
        @update:tags="updateTags"
        @create-tag="createTagAndAttach"
        @toggle-favorite="toggleFavorite"
        @toggle-description="isShowDescription = !isShowDescription"
        @add-content="addContent"
        @trash="trashSnippet"
        @trigger-input="onTriggerInput"
        @trigger-change="onTriggerChange"
      />

      <SnippetContentTabs
        v-if="snippet?.contents && snippet.contents.length > 1"
        :contents="snippet.contents"
        :current-index="currentContentIndex"
        :editing-index="editingTabIndex"
        @switch="switchContent"
        @context-menu="showTabContextMenu"
        @start-edit="startEditTab"
        @end-edit="endEditTab"
        @update-label="updateContentLabel"
        @remove="removeContent"
      />

      <!-- Tab 右键菜单 -->
      <div
        v-if="showContextMenu"
        ref="tabMenuRef"
        role="menu"
        aria-label="标签操作菜单"
        class="fixed z-[1000] min-w-36 overflow-hidden rounded-md border border-line-subtle bg-surface-3 py-1 shadow-lg"
        :style="{ left: contextMenuPosition.x + 'px', top: contextMenuPosition.y + 'px' }"
        @click.stop
        @contextmenu.prevent
      >
        <button
          type="button"
          class="flex w-full items-center gap-2 px-3.5 py-2 text-left text-[13px] text-fg-secondary transition-colors duration-instant hover:bg-surface-hover hover:text-fg-primary"
          role="menuitem"
          @click="handleRenameTab"
        >
          <AppIcon icon="ri-edit-line" :size="14" />
          <span>重命名</span>
        </button>
        <div class="my-1 h-px bg-line-subtle" />
        <button
          type="button"
          class="flex w-full items-center gap-2 px-3.5 py-2 text-left text-[13px] text-danger transition-colors duration-instant hover:bg-danger/8"
          role="menuitem"
          @click="handleDeleteTab"
        >
          <AppIcon icon="ri-delete-bin-line" :size="14" />
          <span>删除</span>
        </button>
      </div>

      <!-- 编辑器区域 -->
      <div class="flex min-h-0 flex-1 flex-col overflow-hidden">
        <!-- 代码预览 -->
        <div
          v-if="isShowCodePreview && hasPreviewContent && snippet"
          class="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <CodePreview :snippet="snippet" @close="isShowCodePreview = false" />
        </div>

        <!-- Markdown 预览 -->
        <div
          v-else-if="isShowMarkdown && hasMarkdownContent"
          class="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <MarkdownPreview
            :content="selectedSnippetContent ?? null"
            @close="isShowMarkdown = false"
          />
        </div>

        <!-- JSON 可视化 -->
        <div
          v-else-if="isShowJsonVisualizer && hasJsonContent"
          class="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <JsonVisualizer
            :content="
              selectedSnippetContent
                ? {
                    id: selectedSnippetContent.id,
                    label: selectedSnippetContent.label,
                    value: selectedSnippetContent.value,
                    language: selectedSnippetContent.language
                  }
                : null
            "
            @close="isShowJsonVisualizer = false"
          />
        </div>

        <!-- 代码截图 -->
        <div v-else-if="isShowCodeScreenshot" class="flex min-h-0 flex-1 flex-col overflow-hidden">
          <CodeScreenshot
            :content="
              selectedSnippetContent
                ? {
                    id: selectedSnippetContent.id,
                    label: selectedSnippetContent.label,
                    value: selectedSnippetContent.value,
                    language: selectedSnippetContent.language
                  }
                : null
            "
            @close="isShowCodeScreenshot = false"
          />
        </div>

        <!-- 编辑器 -->
        <div v-else class="flex min-h-0 flex-1 flex-col overflow-hidden">
          <!-- 搜索框 -->
          <SnippetSearchBar
            v-if="searchQuery || isFocusedSearch"
            ref="searchBarRef"
            :query="searchQuery"
            @update:query="searchQuery = $event"
            @clear="clearSearch"
            @blur="isFocusedSearch = false"
          />

          <div v-if="selectedSnippetContent" class="flex min-h-0 flex-1 flex-col overflow-hidden">
            <SnippetEditorToolbar
              :language="selectedSnippetContent.language"
              :content-type="selectedSnippetContent.contentType ?? 'text'"
              :font-size="settings.fontSize"
              :is-dark="isDark"
              :has-preview="hasPreviewContent"
              :has-markdown="hasMarkdownContent"
              :has-json="hasJsonContent"
              :show-preview="isShowCodePreview"
              :show-markdown="isShowMarkdown"
              :show-presentation="isShowMarkdownPresentation"
              :show-json="isShowJsonVisualizer"
              :show-screenshot="isShowCodeScreenshot"
              @update:language="updateLanguage"
              @update:content-type="updateContentType"
              @decrease-font="decreaseFontSize"
              @increase-font="increaseFontSize"
              @toggle-preview="toggleCodePreview"
              @toggle-markdown="toggleMarkdown"
              @toggle-presentation="toggleMarkdownPresentation"
              @toggle-json="toggleJsonVisualizer"
              @toggle-screenshot="toggleCodeScreenshot"
              @toggle-theme="toggleTheme"
              @search="isFocusedSearch = true"
              @format="formatCode"
              @copy="copyCode"
            />

            <div ref="editorRef" class="min-h-0 flex-1 overflow-hidden" />
          </div>
        </div>
      </div>

      <!-- 底部状态栏 -->
      <div
        class="flex shrink-0 items-center justify-between border-t border-line-subtle bg-surface-0 px-4 py-2 text-xs text-fg-tertiary"
      >
        <span class="capitalize">{{ selectedSnippetContent?.language || 'Plain Text' }}</span>
        <span class="font-mono">
          行 {{ cursorPosition.row + 1 }}, 列 {{ cursorPosition.column + 1 }}
        </span>
      </div>
    </div>
  </div>
</template>
