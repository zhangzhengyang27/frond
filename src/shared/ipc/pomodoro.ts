/**
 * IPC 契约 · 番茄钟（2026-12-02 自 ipc-contract.ts 拆出，C3-6）
 */
import type {
  DailyTrendPoint,
  HeatmapCell,
  PersistedTimerState,
  PomodoroAddTaskOptions,
  PomodoroDataStore,
  PomodoroNotificationMode,
  PomodoroProject,
  PomodoroRecord,
  PomodoroSettings,
  PomodoroShortcutAction,
  PomodoroShortcuts,
  PomodoroStatistics,
  PomodoroTask,
  PomodoroTraySnapshot,
  PomodoroUpdateTaskPayload,
  ProjectDistributionPoint,
  ProjectTimerOverrides,
  TaskCompletionStats
} from './contract-types'

export interface PomodoroIpc {
  // ─────────── 番茄钟（pomodoro:*，2026-09-19 起单对象入参）───────────
  // 原先是位置参数（如 addTask(title, options)）；req 折成对象后，preload 那层仍对
  // 渲染端暴露原 JS 签名，折算在 preload 内完成。res 类型与 d.ts 既有声明一致。
  'pomodoro:getTasks': { req: void; res: PomodoroTask[] }
  'pomodoro:addTask': {
    req: { title: string; options?: PomodoroAddTaskOptions }
    res: PomodoroTask
  }
  'pomodoro:updateTask': {
    req: { id: string; updates: PomodoroUpdateTaskPayload }
    res: PomodoroTask | null
  }
  'pomodoro:deleteTask': { req: { id: string }; res: boolean }
  'pomodoro:completeTask': { req: { id: string }; res: PomodoroTask | null }
  /** B60-22：前台是否为 Frond 自家窗口（严格模式 blur 判定排除自身） */
  'pomodoro:isFrondFrontmost': { req: void; res: boolean }
  /** summary 从 store 返回类型派生：这里抄一份的话 store 加字段不会报错 */
  'pomodoro:task:detail': {
    req: { taskId: string }
    res: {
      task: PomodoroTask
      project: PomodoroProject | null
      records: PomodoroRecord[]
      summary: ReturnType<PomodoroDataStore['getTaskSummary']>
    } | null
  }
  'pomodoro:task:export': {
    req: {
      format: 'csv' | 'markdown'
      fileBaseName: string
      payload: {
        title: string
        projectName: string | null
        records: Array<{
          startedAt: number
          endedAt: number
          durationMs: number
          type: 'work' | 'shortBreak' | 'longBreak'
          note: string | null
        }>
      }
    }
    res: { ok: boolean; canceled: boolean; path: string | null; error?: string }
  }
  'pomodoro:projects:getAll': { req: void; res: PomodoroProject[] }
  'pomodoro:projects:add': { req: { name: string; color?: string }; res: PomodoroProject }
  'pomodoro:projects:update': {
    req: { id: string; updates: { name?: string; color?: string; sortOrder?: number } }
    res: PomodoroProject | null
  }
  'pomodoro:projects:delete': { req: { id: string }; res: boolean }
  'pomodoro:projects:settings:get': {
    req: { projectId: string }
    res: ProjectTimerOverrides | null
  }
  'pomodoro:projects:settings:all': { req: void; res: Record<string, ProjectTimerOverrides> }
  'pomodoro:projects:settings:save': {
    req: { projectId: string; overrides: ProjectTimerOverrides }
    res: ProjectTimerOverrides
  }
  'pomodoro:projects:settings:delete': { req: { projectId: string }; res: boolean }
  'pomodoro:timerState:getAll': { req: void; res: Record<string, PersistedTimerState> }
  'pomodoro:timerState:get': { req: { projectId: string }; res: PersistedTimerState | null }
  'pomodoro:timerState:save': {
    req: { projectId: string; state: PersistedTimerState }
    res: void
  }
  'pomodoro:timerState:delete': { req: { projectId: string }; res: boolean }
  'pomodoro:addRecord': {
    req: { record: Omit<PomodoroRecord, 'id' | 'date'> }
    res: PomodoroRecord
  }
  'pomodoro:getRecords': { req: void; res: PomodoroRecord[] }
  'pomodoro:getTodayRecords': { req: void; res: PomodoroRecord[] }
  'pomodoro:getFreeRecords': { req: void; res: PomodoroRecord[] }
  'pomodoro:getRecordsByRange': {
    req: { from: number; to: number; projectId?: string | null }
    res: PomodoroRecord[]
  }
  'pomodoro:getThisWeekRecords': { req: void; res: PomodoroRecord[] }
  'pomodoro:getThisMonthRecords': { req: void; res: PomodoroRecord[] }
  'pomodoro:getStatistics': { req: void; res: PomodoroStatistics }
  'pomodoro:getSettings': { req: void; res: PomodoroSettings }
  'pomodoro:saveSettings': {
    req: { settings: Partial<PomodoroSettings> }
    res: PomodoroSettings
  }
  'pomodoro:record:get': {
    req: { id: string }
    res: NonNullable<ReturnType<PomodoroDataStore['getRecordDetail']>> | null
  }
  'pomodoro:record:updateNote': {
    req: { id: string; note: string }
    res: PomodoroRecord | null
  }
  'pomodoro:stats:dailyTrend': {
    req: { days: number; endDate?: number }
    res: DailyTrendPoint[]
  }
  'pomodoro:stats:projectDistribution': {
    req: { from: number; to: number }
    res: ProjectDistributionPoint[]
  }
  'pomodoro:stats:focusHeatmap': {
    req: { days: number; endDate?: number }
    res: HeatmapCell[]
  }
  'pomodoro:stats:taskCompletionStats': {
    req: { from: number; to: number }
    res: TaskCompletionStats
  }
  'pomodoro:todoist:getToken': { req: void; res: string }
  'pomodoro:todoist:setToken': { req: { token: string }; res: { ok: boolean } }
  'pomodoro:todoist:import': {
    req: void
    res: {
      ok: boolean
      error?: string
      tasks?: Array<{ externalId: string; title: string }>
    }
  }
  'pomodoro:todoist:complete': {
    req: { externalId: string }
    res: { ok: boolean; error?: string }
  }
  'pomodoro:integration:getMode': { req: void; res: PomodoroNotificationMode }
  'pomodoro:integration:setMode': {
    req: { mode: PomodoroNotificationMode }
    res: PomodoroNotificationMode
  }
  'pomodoro:integration:testNotification': { req: void; res: void }
  'pomodoro:integration:notify': {
    /** 事件枚举内联：主服务里同样是内联联合类型，不在这里另立同义定义 */
    req: { event: 'start' | 'break' | 'complete' | 'pause' | 'remind'; message?: string }
    res: number | null
  }
  'pomodoro:integration:getShortcuts': { req: void; res: PomodoroShortcuts }
  'pomodoro:integration:setShortcut': {
    req: { action: PomodoroShortcutAction; accelerator: string }
    res: { shortcuts: PomodoroShortcuts; failed: string[] }
  }
  'pomodoro:integration:resetShortcuts': {
    req: void
    res: { shortcuts: PomodoroShortcuts; failed: string[] }
  }
  'pomodoro:integration:updateTraySnapshot': {
    req: { patch: Partial<PomodoroTraySnapshot> }
    res: PomodoroTraySnapshot
  }
  'pomodoro:integration:getTraySnapshot': { req: void; res: PomodoroTraySnapshot }
  'pomodoro:integration:describeTraySnapshot': {
    req: void
    res: { primary: string; secondary: string }
  }
  'pomodoro:integration:setFocusMode': {
    req: { enabled: boolean }
    res: PomodoroTraySnapshot
  }
  'pomodoro:integration:getFocusMode': { req: void; res: boolean }
  'pomodoro:integration:updateProjects': {
    req: {
      projects: Array<{ id: string; name: string; isActive: boolean }>
      focusedProjectId: string | null
    }
    res: { ok: boolean }
  }
}
