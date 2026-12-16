import { ipcRenderer } from 'electron'
import type { PomodoroTraySnapshot } from './index.d'
import type { IpcRequest } from '../shared/ipc-contract'
import { typedInvoke } from './typedIpc'

/**
 * 番茄钟相关 API。
 * 从 index.ts 拆出：原单文件经 prettier 格式化后会超过 1000 行体量棘轮上限。
 */
export const pomodoroApi = {
  // 任务管理
  getTasks: () => typedInvoke('pomodoro:getTasks'),
  addTask: (title: string, options?: IpcRequest<'pomodoro:addTask'>['options']) =>
    typedInvoke('pomodoro:addTask', { title, options }),
  updateTask: (id: string, updates: IpcRequest<'pomodoro:updateTask'>['updates']) =>
    typedInvoke('pomodoro:updateTask', { id, updates }),
  deleteTask: (id: string) => typedInvoke('pomodoro:deleteTask', { id }),
  completeTask: (id: string) => typedInvoke('pomodoro:completeTask', { id }),
  /** B60-22：前台是否为 Frond 自家窗口（严格模式 blur 判定排除自身） */
  isFrondFrontmost: () => typedInvoke('pomodoro:isFrondFrontmost'),
  // 项目管理
  projects: {
    getAll: () => typedInvoke('pomodoro:projects:getAll'),
    add: (name: string, color?: string) => typedInvoke('pomodoro:projects:add', { name, color }),
    update: (id: string, updates: IpcRequest<'pomodoro:projects:update'>['updates']) =>
      typedInvoke('pomodoro:projects:update', { id, updates }),
    delete: (id: string) => typedInvoke('pomodoro:projects:delete', { id }),
    settings: {
      get: (projectId: string) => typedInvoke('pomodoro:projects:settings:get', { projectId }),
      all: () => typedInvoke('pomodoro:projects:settings:all'),
      save: (
        projectId: string,
        overrides: IpcRequest<'pomodoro:projects:settings:save'>['overrides']
      ) => typedInvoke('pomodoro:projects:settings:save', { projectId, overrides }),
      delete: (projectId: string) => typedInvoke('pomodoro:projects:settings:delete', { projectId })
    }
  },
  // M14 / M15：每项目 timer state 持久化
  timerState: {
    getAll: () => typedInvoke('pomodoro:timerState:getAll'),
    get: (projectId: string) => typedInvoke('pomodoro:timerState:get', { projectId }),
    save: (projectId: string, state: IpcRequest<'pomodoro:timerState:save'>['state']) =>
      typedInvoke('pomodoro:timerState:save', { projectId, state }),
    delete: (projectId: string) => typedInvoke('pomodoro:timerState:delete', { projectId })
  },
  // 记录管理
  addRecord: (record: IpcRequest<'pomodoro:addRecord'>['record']) =>
    typedInvoke('pomodoro:addRecord', { record }),
  getRecords: () => typedInvoke('pomodoro:getRecords'),
  getTodayRecords: () => typedInvoke('pomodoro:getTodayRecords'),
  getFreeRecords: () => typedInvoke('pomodoro:getFreeRecords'),
  getRecordsByRange: (opts: { from: number; to: number; projectId?: string | null }) =>
    typedInvoke('pomodoro:getRecordsByRange', opts),
  getThisWeekRecords: () => typedInvoke('pomodoro:getThisWeekRecords'),
  getThisMonthRecords: () => typedInvoke('pomodoro:getThisMonthRecords'),
  getStatistics: () => typedInvoke('pomodoro:getStatistics'),
  // P1-1：详情页
  task: {
    detail: (taskId: string) => typedInvoke('pomodoro:task:detail', { taskId }),
    export: (
      format: 'csv' | 'markdown',
      fileBaseName: string,
      payload: IpcRequest<'pomodoro:task:export'>['payload']
    ) => typedInvoke('pomodoro:task:export', { format, fileBaseName, payload })
  },
  record: {
    get: (id: string) => typedInvoke('pomodoro:record:get', { id }),
    updateNote: (id: string, note: string) =>
      typedInvoke('pomodoro:record:updateNote', { id, note })
  },
  // P2-7：Todoist 任务集成
  todoist: {
    getToken: () => typedInvoke('pomodoro:todoist:getToken'),
    setToken: (token: string) => typedInvoke('pomodoro:todoist:setToken', { token }),
    importTasks: () => typedInvoke('pomodoro:todoist:import'),
    complete: (externalId: string) => typedInvoke('pomodoro:todoist:complete', { externalId })
  },
  // 集成（P0-4）
  integration: {
    getMode: () => typedInvoke('pomodoro:integration:getMode'),
    setMode: (mode: 'normal' | 'strong' | 'silent') =>
      typedInvoke('pomodoro:integration:setMode', { mode }),
    testNotification: () => typedInvoke('pomodoro:integration:testNotification'),
    notify: (event: 'start' | 'break' | 'complete' | 'pause' | 'remind', message?: string) =>
      typedInvoke('pomodoro:integration:notify', { event, message }),
    getShortcuts: () => typedInvoke('pomodoro:integration:getShortcuts'),
    setShortcut: (action: 'toggle' | 'skip' | 'reset', accelerator: string) =>
      typedInvoke('pomodoro:integration:setShortcut', { action, accelerator }),
    resetShortcuts: () => typedInvoke('pomodoro:integration:resetShortcuts'),
    updateTraySnapshot: (patch: IpcRequest<'pomodoro:integration:updateTraySnapshot'>['patch']) =>
      typedInvoke('pomodoro:integration:updateTraySnapshot', { patch }),
    getTraySnapshot: () => typedInvoke('pomodoro:integration:getTraySnapshot'),
    // B5 修复：主进程只有收到 subscribeSnapshot 才开始推送 traySnapshot
    // （src/main/modules/pomodoro.ts ipcMain.on('pomodoro:integration:subscribeSnapshot')），
    // 旧版 preload 未暴露本方法导致推送永不发生 → 悬浮窗只能本地估算
    subscribeSnapshot: () => ipcRenderer.send('pomodoro:integration:subscribeSnapshot'),
    describeTraySnapshot: () => typedInvoke('pomodoro:integration:describeTraySnapshot'),
    setFocusMode: (enabled: boolean) =>
      typedInvoke('pomodoro:integration:setFocusMode', { enabled }),
    getFocusMode: () => typedInvoke('pomodoro:integration:getFocusMode'),
    onTraySnapshot: (cb: (payload: PomodoroTraySnapshot) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, payload: PomodoroTraySnapshot): void =>
        cb(payload)
      ipcRenderer.on('pomodoro:integration:traySnapshot', listener)
      return () => ipcRenderer.removeListener('pomodoro:integration:traySnapshot', listener)
    },
    onShortcut: (cb: (event: { action: 'toggle' | 'skip' | 'reset' }) => void) => {
      const listener = (
        _e: Electron.IpcRendererEvent,
        payload: { action: 'toggle' | 'skip' | 'reset' }
      ): void => cb(payload)
      ipcRenderer.on('pomodoro:shortcut', listener)
      return () => ipcRenderer.removeListener('pomodoro:shortcut', listener)
    },
    onFocusProject: (cb: (event: { projectId: string }) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, payload: { projectId: string }): void =>
        cb(payload)
      ipcRenderer.on('pomodoro:focusProject', listener)
      return () => ipcRenderer.removeListener('pomodoro:focusProject', listener)
    },
    updateProjects: (
      projects: Array<{ id: string; name: string; isActive: boolean }>,
      focusedProjectId: string | null
    ) => typedInvoke('pomodoro:integration:updateProjects', { projects, focusedProjectId })
  },
  // M5：迷你悬浮窗
  mini: {
    show: () => typedInvoke('pomodoro:mini:show'),
    hide: () => typedInvoke('pomodoro:mini:hide'),
    toggle: () => typedInvoke('pomodoro:mini:toggle'),
    isVisible: () => typedInvoke('pomodoro:mini:isVisible')
  },
  // 远程快捷键：胶囊「开始专注」内联页等外部入口触发（与全局快捷键同链路）
  dispatchShortcut: (action: 'toggle' | 'skip' | 'reset') =>
    typedInvoke('pomodoro:dispatchShortcut', { action }),
  // 统计扩展
  stats: {
    getDailyTrend: (days: number, endDate?: number) =>
      typedInvoke('pomodoro:stats:dailyTrend', { days, endDate }),
    getProjectDistribution: (from: number, to: number) =>
      typedInvoke('pomodoro:stats:projectDistribution', { from, to }),
    getFocusHeatmap: (days: number, endDate?: number) =>
      typedInvoke('pomodoro:stats:focusHeatmap', { days, endDate }),
    getTaskCompletionStats: (from: number, to: number) =>
      typedInvoke('pomodoro:stats:taskCompletionStats', { from, to })
  },
  // 设置管理
  getSettings: () => typedInvoke('pomodoro:getSettings'),
  saveSettings: (settings: IpcRequest<'pomodoro:saveSettings'>['settings']) =>
    typedInvoke('pomodoro:saveSettings', { settings })
}
