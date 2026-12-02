/**
 * Frond · 空态建议（C3 第三刀，2026-12-02 自 LauncherApp.vue 抽出）
 *
 * 空态不是「列表为空」那么简单：它要按优先级拼出「下一个会议 → 置顶剪贴板 →
 * 第一方入口 → 最近使用 → 收藏 → 最近搜索」，并且每一路都必须限时——
 * EventKit 首次授权或主进程卡住时，宁可少一行也不能让整屏空白。
 */
import { ref, type Ref } from 'vue'
import type { CommandEntry } from '@shared/commands'
import { FIRST_PARTY_COMMANDS } from '@shared/commands'
import type { ScoredEntry } from '@shared/search'
import { moduleToEntry } from './useCommandSources'
import { fileEntryFromKey } from './launcherInteractions'

/** 空态置顶「下一个会议」愿意等多久（超了就先上固定建议） */
const MEETING_WAIT_MS = 400

export interface SuggestionDeps {
  entries: Ref<CommandEntry[]>
  favoriteKeys: Ref<string[]>
  historyCache: Ref<string[]>
}

export function useLauncherSuggestions(deps: SuggestionDeps) {
  const suggestions = ref<ScoredEntry[]>([])

  /** 下一个会议条目（V4 P0-1 批次4：Raycast 空态「next event」对齐）。
   *  仅在有可入会链接时展示；未授权/非 mac/查询失败静默无条目。 */
  async function fetchNextMeetingEntry(): Promise<CommandEntry | null> {
    try {
      const { auth, next } = await window.api.calendar.next()
      if (auth !== 'authorized' || !next?.meeting) return null
      const start = new Date(next.startMs)
      const hm = `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`
      return {
        key: 'cal:next',
        icon: 'calendar-line',
        title: `${hm} ${next.title}`,
        subtitle: `日程 · ${next.meeting.provider}`,
        badge: '会议',
        action: { type: 'openUrl', url: next.meeting.url }
      }
    } catch {
      return null
    }
  }

  /** 置顶剪贴板条目（P-3 空态上下文第二批）：走主进程投影（filter+截断在主进程内，
   *  不把含解密全文的整份历史拉过 IPC——审查 Important #2，对齐 B53-3a 口径）。 */
  async function fetchPinnedClipEntries(limit: number): Promise<CommandEntry[]> {
    try {
      const items = (await window.api.clipHist.listPinned(limit)) as Array<{
        id: string
        kind: 'text' | 'image' | 'files' | 'link'
        title: string
      }>
      return items.map(
        (it): CommandEntry => ({
          key: `clip:${it.id}`,
          icon: it.kind === 'image' ? 'image-line' : 'clipboard-line',
          title: it.title || (it.kind === 'image' ? '图片' : '剪贴板'),
          subtitle: '剪贴板 · 置顶',
          badge: '剪贴板',
          action: { type: 'clipboardItem', id: it.id }
        })
      )
    } catch {
      return []
    }
  }

  async function refreshSuggestions(): Promise<void> {
    const seen = new Set<string>()
    const list: CommandEntry[] = []
    // 下一个会议置顶（Raycast 空态对齐）。**不能无限等它**：EventKit 首次授权/慢查询时
    // 这一路会挂住，整个空态就成了空白面板（e2e 实测 25s 采不到一行）。
    // 400ms 拿不到就先上固定建议，下一次唤起/查询自然会再补——少一行会议比一屏空白好。
    const meeting = await Promise.race([
      fetchNextMeetingEntry(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), MEETING_WAIT_MS))
    ])
    if (meeting) {
      seen.add(meeting.key)
      list.push(meeting)
    }
    // 置顶剪贴板（P-3 空态上下文）：与会更同款限时竞速——cliphist:list 是主进程内存读，
    // 通常远快于 400ms，但万一挂住同样不许拖空白整屏
    const pinnedClips = await Promise.race([
      fetchPinnedClipEntries(3),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), MEETING_WAIT_MS))
    ])
    for (const e of pinnedClips ?? []) {
      if (!seen.has(e.key)) {
        seen.add(e.key)
        list.push(e)
      }
    }
    // 固定命令：第一方内联页（Raycast 根态建议）
    for (const entry of FIRST_PARTY_COMMANDS) {
      if (!seen.has(entry.key)) {
        seen.add(entry.key)
        list.push(entry)
      }
    }
    try {
      const [recentIds, favIds] = await Promise.all([
        // frecency 全类型后记录含 app:/syscmd: 等非模块 key：多取一些，
        // 只让能映射成模块条目的前 6 个占用建议位
        window.api.usage.getRecent(20),
        window.api.usage.getFavorites()
      ])
      // 同一份数据供查询态置顶用（refreshSuggestions 在 onShown 里会重跑）
      deps.favoriteKeys.value = favIds
      let recentTaken = 0
      for (const raw of recentIds) {
        if (recentTaken >= 6) break
        // P-3 frecency 全类型：app/plugin 等同步条目直接在全量条目里反查；文件 key
        // 从路径合成条目；clip:/snip: 展示数据不在本进程，防悬空跳过（置顶剪贴板
        // 已走上面的专用段，不靠 usage 反查）
        const e =
          deps.entries.value.find((x) => x.key === raw) ??
          moduleToEntry(raw) ??
          fileEntryFromKey(raw)
        if (!e || seen.has(e.key)) continue
        seen.add(e.key)
        list.push(e)
        recentTaken++
      }
      for (const raw of favIds) {
        // key 可以是任意条目类型（app:/quicklink:/firstparty:…）：先在当前全量条目里解析，
        // 解析不到（应用卸载、快捷链接删除）才跳过。moduleToEntry 兜住历史上的模块 key 形态。
        const e = deps.entries.value.find((x) => x.key === raw) ?? moduleToEntry(raw)
        if (!e || seen.has(e.key)) continue
        seen.add(e.key)
        list.push(e)
      }
    } catch {
      /* 使用记录读取失败时仅展示固定动作 */
    }
    // P2-9：最近搜索历史（最多 5 条，排在固定动作之后）
    try {
      const history = await window.api.searchHistory.get()
      deps.historyCache.value = history // B1：↑ 恢复搜索历史用（最新在前）
      for (const q of history.slice(0, 5)) {
        const key = `history:${q}`
        if (!seen.has(key)) {
          seen.add(key)
          list.push({
            key,
            icon: 'history-line',
            title: q,
            subtitle: '最近搜索',
            badge: '最近搜索',
            action: { type: 'searchQuery', query: q }
          })
        }
      }
    } catch {
      /* 搜索历史读取失败不阻塞 */
    }
    suggestions.value = list.slice(0, 10).map((entry) => ({ entry, highlight: null, score: 0 }))
  }

  return { suggestions, refreshSuggestions }
}
