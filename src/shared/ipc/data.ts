/**
 * IPC 契约 · 标签 / 提醒 / 笔记 / 片段 / 剪辑 / 文件夹（2026-12-02 自 ipc-contract.ts 拆出，C3-6）
 */
import type { FolderDataStore, NoteFilter, ReminderFilter, SnippetDataStore, SnippetFilter, SnippetImportResult, TagDataStore, notesRepository, reminderService } from './contract-types'

export interface DataIpc {
  // ─────────── 标签（tag:*）与使用统计（usage:*）───────────
  // 这两个家族的主进程只是 store 的纯转发层，res 直接取 store 方法的返回类型：
  // 登记册不再复述形状，store 改签名时这里编译期就报。
  'tag:getTags': { req: void; res: ReturnType<TagDataStore['getTags']> }
  'tag:getTagById': { req: { id: string }; res: ReturnType<TagDataStore['getTagById']> }
  'tag:addTag': {
    req: { name: string; opts?: { parentId?: string } }
    res: ReturnType<TagDataStore['addTag']>
  }
  'tag:updateTag': {
    req: { id: string; updates: Parameters<TagDataStore['updateTag']>[1] }
    res: ReturnType<TagDataStore['updateTag']>
  }
  'tag:deleteTag': { req: { id: string }; res: ReturnType<TagDataStore['deleteTag']> }
  'tag:getTagsByIds': { req: { ids: string[] }; res: ReturnType<TagDataStore['getTagsByIds']> }

  'usage:recordUse': { req: { moduleId: string }; res: void }
  'usage:getRecent': { req: { limit?: number }; res: string[] }
  'usage:getStats': {
    req: void
    res: Array<{ moduleId: string; useCount: number; usedAt: number }>
  }
  'usage:clearRecent': { req: void; res: void }
  'usage:addFavorite': { req: { moduleId: string }; res: void }
  'usage:removeFavorite': { req: { moduleId: string }; res: void }
  'usage:isFavorite': { req: { moduleId: string }; res: boolean }
  'usage:getFavorites': { req: void; res: string[] }
  'usage:toggleFavorite': { req: { moduleId: string }; res: boolean }

  // ─────────── 提醒事项（reminders:*）───────────
  // req/res 全部从 ReminderService 的方法签名派生：这些通道是纯转发层，
  // 登记册复述一遍形状只会造成漂移（该服务的 data/patch 参数就是线格式）。
  'reminders:list': {
    req: { filter?: ReminderFilter }
    res: ReturnType<typeof reminderService.list>
  }
  'reminders:get': { req: { id: string }; res: ReturnType<typeof reminderService.get> }
  'reminders:create': {
    req: Parameters<typeof reminderService.create>[0]
    res: ReturnType<typeof reminderService.create>
  }
  'reminders:update': {
    req: { id: string; patch: Parameters<typeof reminderService.update>[1] }
    res: ReturnType<typeof reminderService.update>
  }
  'reminders:complete': {
    req: { id: string }
    res: ReturnType<typeof reminderService.complete>
  }
  'reminders:uncomplete': {
    req: { id: string }
    res: ReturnType<typeof reminderService.uncomplete>
  }
  'reminders:remove': {
    req: { id: string }
    res: ReturnType<typeof reminderService.remove>
  }
  'reminders:countActive': { req: void; res: ReturnType<typeof reminderService.countActive> }

  // ─────────── 笔记（notes:*）／片段（snippet:*）／剪辑（clip:*）───────────
  // 同样全部派生自仓库/store/service 的方法签名（这三个家族是纯转发层）。
  'notes:list': {
    req: { filter?: NoteFilter }
    res: ReturnType<typeof notesRepository.getNotes>
  }
  'notes:get': {
    req: { id: string }
    res: NonNullable<ReturnType<typeof notesRepository.getNoteById>> | null
  }
  'notes:create': {
    req: Parameters<typeof notesRepository.addNote>[0]
    res: ReturnType<typeof notesRepository.addNote>
  }
  'notes:update': {
    req: { id: string; updates: Parameters<typeof notesRepository.updateNote>[1] }
    res: ReturnType<typeof notesRepository.updateNote>
  }
  'notes:trash': { req: { id: string }; res: ReturnType<typeof notesRepository.trashNote> }
  'notes:restore': { req: { id: string }; res: ReturnType<typeof notesRepository.restoreNote> }
  'notes:delete': {
    req: { id: string }
    res: ReturnType<typeof notesRepository.permanentlyDeleteNote>
  }
  'notes:emptyTrash': { req: void; res: ReturnType<typeof notesRepository.emptyTrash> }
  'notes:togglePin': { req: { id: string }; res: ReturnType<typeof notesRepository.togglePin> }
  'notes:stats': { req: void; res: ReturnType<typeof notesRepository.getStatistics> }
  'notes:folders': { req: void; res: ReturnType<typeof notesRepository.getFolders> }
  'notes:createFolder': {
    req: { name: string }
    res: ReturnType<typeof notesRepository.addFolder>
  }
  'notes:renameFolder': {
    req: { id: string; name: string }
    res: ReturnType<typeof notesRepository.updateFolder>
  }
  'notes:deleteFolder': {
    req: { id: string }
    res: ReturnType<typeof notesRepository.deleteFolder>
  }

  /** B53-3b：胶囊根搜索轻路径——LIMIT + 不解密 contents */
  'snippet:quickSearch': {
    req: { query: string; limit: number }
    res: Array<{ id: string; name: string; language: string }>
  }
  'snippet:getSnippets': {
    req: { filters?: SnippetFilter }
    res: ReturnType<SnippetDataStore['getSnippets']>
  }
  'snippet:listSnippets': {
    req: { filters?: SnippetFilter; limit: number; offset: number }
    res: ReturnType<SnippetDataStore['listSnippets']>
  }
  'snippet:getSnippetById': {
    req: { id: string }
    res: ReturnType<SnippetDataStore['getSnippetById']>
  }
  'snippet:addSnippet': {
    req: Parameters<SnippetDataStore['addSnippet']>[0]
    res: ReturnType<SnippetDataStore['addSnippet']>
  }
  'snippet:updateSnippet': {
    req: { id: string; updates: Parameters<SnippetDataStore['updateSnippet']>[1] }
    res: ReturnType<SnippetDataStore['updateSnippet']>
  }
  'snippet:deleteSnippet': {
    req: { id: string }
    res: ReturnType<SnippetDataStore['deleteSnippet']>
  }
  'snippet:permanentlyDeleteSnippet': {
    req: { id: string }
    res: ReturnType<SnippetDataStore['permanentlyDeleteSnippet']>
  }
  'snippet:restoreSnippet': {
    req: { id: string }
    res: ReturnType<SnippetDataStore['restoreSnippet']>
  }
  'snippet:duplicateSnippet': {
    req: { id: string }
    res: ReturnType<SnippetDataStore['duplicateSnippet']>
  }
  'snippet:getStatistics': { req: void; res: ReturnType<SnippetDataStore['getStatistics']> }
  'snippet:emptyTrash': { req: void; res: ReturnType<SnippetDataStore['emptyTrash']> }
  'snippet:exportAll': {
    req: void
    res: {
      ok: boolean
      canceled?: boolean
      filePath?: string
      count?: number
      error?: string
    }
  }
  'snippet:importFile': {
    req: void
    res: SnippetImportResult & { ok: boolean; canceled?: boolean; error?: string }
  }
  /** P-3：从 Espanso match YAML 导入（date/clipboard var 映射，其余降级输入参数并警告） */
  'snippet:importEspanso': {
    req: void
    res: {
      ok: boolean
      canceled?: boolean
      error?: string
      imported: number
      skipped: number
      total: number
      warnings: string[]
    }
  }
  /** B58：触发词冲突查询（编辑器实时提示）；无冲突返回 undefined */
  'snippet:findTriggerConflict': {
    req: { trigger: string; excludeId: string }
    res: { id: string; name: string } | undefined
  }
  /** B58 批C：胶囊轻路径索引（不解密 contents，替代全库解密重路径） */
  'snippet:getIndex': {
    req: void
    res: Array<{
      id: string
      name: string
      description: string
      language: string
      blockCount: number
    }>
  }
  /** B58 批C：复制指定块并粘贴到前台应用（胶囊 ⇧↵）；无授权时退化仅复制 */
  'snippet:pasteToForeground': {
    req: { id: string; blockIndex?: number }
    res: { ok: boolean; error?: string }
  }

  // ─────────── 文件夹（folder:*）───────────
  'folder:selectSavePath': {
    req: { defaultName?: string; filters?: Array<{ name: string; extensions: string[] }> }
    res: string | null
  }
  'folder:getFolders': { req: void; res: ReturnType<FolderDataStore['getAllFolders']> }
  'folder:getFolderTree': { req: void; res: ReturnType<FolderDataStore['getFolderTree']> }
  'folder:getFolderById': {
    req: { id: string }
    res: ReturnType<FolderDataStore['getFolderById']>
  }
  'folder:getFoldersByParentId': {
    req: { parentId: string | null }
    res: ReturnType<FolderDataStore['getFoldersByParentId']>
  }
  'folder:addFolder': {
    /** 线格式就是「调用方给的那一份」：store 的入参多出 orderIndex（主进程补 0 再自动重算），
     *  所以这里不能直接 Parameters<...>[0] 派生 */
    req: {
      name: string
      parentId?: string | null
      icon?: string | null
      defaultLanguage?: string
      isOpen?: boolean
    }
    res: ReturnType<FolderDataStore['addFolder']>
  }
  'folder:updateFolder': {
    req: { id: string; updates: Parameters<FolderDataStore['updateFolder']>[1] }
    res: ReturnType<FolderDataStore['updateFolder']>
  }
  'folder:deleteFolder': {
    req: { id: string }
    res: ReturnType<FolderDataStore['deleteFolder']>
  }
  'folder:updateFolderOrder': {
    req: { folderId: string; newParentId: string | null; newOrderIndex: number }
    res: boolean
  }
  'folder:canMoveFolder': {
    req: { folderId: string; targetParentId: string | null }
    res: ReturnType<FolderDataStore['canMoveFolder']>
  }

}
