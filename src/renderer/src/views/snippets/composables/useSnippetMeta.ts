import { ref } from 'vue'
import type { Snippet, Tag } from '@preload/index.d'
import { confirm } from '@composables/useConfirm'

/**
 * 片段编辑器 · 元数据（C3-4，2026-12-02 自 Editor.vue 抽出）
 *
 * 名称/描述/触发词/收藏/标签/回收站：全部是「改完直写、失败不改 UI」的同一套口径。
 * 触发词冲突只提示不拦截（300ms 防抖）。
 */
export interface SnippetMetaDeps {
  snippet: () => Snippet | null
  updateSnippet: (s: Snippet | null) => void
  deleted: (id: string) => void
}

export function useSnippetMeta(deps: SnippetMetaDeps) {
  const isShowDescription = ref(false)
  const snippetTags = ref<string[]>([])
  const allTags = ref<Tag[]>([])
  const triggerConflict = ref<string | null>(null)
  let triggerConflictTimer: number | null = null

  // 切换收藏
  async function toggleFavorite(): Promise<void> {
    const snippet = deps.snippet()
    if (!snippet) return
    try {
      const updated = await window.api.snippet.updateSnippet(snippet.id, {
        isFavorites: !snippet.isFavorites
      })
      if (updated) deps.updateSnippet(updated)
    } catch (error) {
      console.error('更新收藏状态失败:', error)
    }
  }

  // 更新名称（blur/确认时直写；不再叠加 addToUpdateQueue——那会在 500ms 后
  // 对同一字段重复写一次 IPC，防抖队列对这些非连续输入场景形同虚设）
  async function updateName(name: string): Promise<void> {
    const snippet = deps.snippet()
    if (!snippet) return
    // B56-5：值未变不写库——否则 blur 一发 IPC、updatedAt 跳顶、选中弹回
    if (name === snippet.name) return
    const updated = await window.api.snippet.updateSnippet(snippet.id, { name })
    if (updated) deps.updateSnippet(updated)
  }

  // 更新描述
  async function updateDescription(description: string): Promise<void> {
    const snippet = deps.snippet()
    if (!snippet) return
    if (description === snippet.description) return
    const updated = await window.api.snippet.updateSnippet(snippet.id, { description })
    if (updated) deps.updateSnippet(updated)
  }

  // 更新文本扩展触发词（M5.1）
  async function updateTrigger(trigger: string): Promise<void> {
    const snippet = deps.snippet()
    if (!snippet) return
    // B56-5 同口径：值未变不写库——change 在 blur 时也触发，无谓写库会让
    // updatedAt 跳顶、列表选中弹回
    if (trigger === (snippet.trigger ?? '')) return
    const updated = await window.api.snippet.updateSnippet(snippet.id, { trigger })
    if (updated) deps.updateSnippet(updated)
  }

  // B58：触发词冲突实时检测——两个片段同触发词时扩展只会命中其一，
  // 此前无任何提示（repo.findTriggerConflict 一直没有消费者）。
  // 输入 300ms 防抖查一次；保存仍允许，只提示不拦截
  async function checkTriggerConflict(trigger: string): Promise<void> {
    const snippet = deps.snippet()
    if (!snippet) return
    const t = trigger.trim()
    if (!t) {
      triggerConflict.value = null
      return
    }
    try {
      const conflict = await window.api.snippet.findTriggerConflict(t, snippet.id)
      triggerConflict.value = conflict?.name ?? null
    } catch {
      triggerConflict.value = null
    }
  }

  function onTriggerInput(value: string): void {
    if (triggerConflictTimer !== null) window.clearTimeout(triggerConflictTimer)
    triggerConflictTimer = window.setTimeout(() => {
      triggerConflictTimer = null
      void checkTriggerConflict(value)
    }, 300)
  }

  async function onTriggerChange(event: Event): Promise<void> {
    const value = (event.target as HTMLInputElement).value.trim()
    await updateTrigger(value)
    void checkTriggerConflict(value)
  }

  // B58：编辑器内直接移入回收站（此前必须回列表右键）
  async function trashSnippet(): Promise<void> {
    const snippet = deps.snippet()
    if (!snippet) return
    const ok = await confirm({
      title: `移入回收站「${snippet.name || '未命名片段'}」？`,
      message: '可随时在回收站中恢复。',
      confirmText: '移入回收站',
      danger: true
    })
    if (!ok) return
    try {
      const id = snippet.id
      await window.api.snippet.deleteSnippet(id)
      deps.deleted(id)
      deps.updateSnippet(null)
    } catch (error) {
      console.error('移入回收站失败:', error)
    }
  }

  // 更新标签
  async function updateTags(tagIds: string[]): Promise<void> {
    const snippet = deps.snippet()
    if (!snippet) return
    // 清理数据，确保只传递可序列化的基本类型
    const cleanTagIds = JSON.parse(JSON.stringify(tagIds)) as string[]
    const updated = await window.api.snippet.updateSnippet(snippet.id, {
      tagIds: cleanTagIds
    })
    if (updated) deps.updateSnippet(updated)
  }

  /** B56-7：新建标签并挂到当前片段（TagInput 的 create 通道） */
  async function createTagAndAttach(name: string): Promise<void> {
    const snippet = deps.snippet()
    if (!snippet) return
    try {
      const existing = await window.api.tag.getTags()
      const tag =
        existing.find((t) => t.name.toLowerCase() === name.toLowerCase()) ??
        (await window.api.tag.addTag(name))
      await updateTags([...(snippet.tagIds ?? []), tag.id])
      allTags.value = await window.api.tag.getTags()
    } catch (error) {
      console.error('新建标签失败:', error)
    }
  }

  // 加载标签
  async function loadTags(): Promise<void> {
    const snippet = deps.snippet()
    if (snippet?.tagIds && snippet.tagIds.length > 0) {
      snippetTags.value = [...snippet.tagIds]
      // B56-7：候选集必须是全部标签（此前只取已挂载的，再滤已选 → 恒空，标签加不上）
      allTags.value = await window.api.tag.getTags()
    } else {
      snippetTags.value = []
      allTags.value = []
    }
  }

  return {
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
  }
}
