/**
 * Frond · IPC 登记册（typed subset，已接线的部分参与编译期约束）
 *
 * - **key 就是通道原文**（既有 `recording.list` 这种点号命名，也有 `marker:addMarker`、
 *   `update:check` 这种冒号命名 —— 反映真实通道，不做统一改写）
 * - 约定：一个通道一个 `req` 对象（无入参写 void），返回类型即 `res`
 * - 已登记通道的强制接线点：主进程 `src/main/ipc/typedIpc.ts` 的 typedHandle、
 *   preload 的 typedInvoke —— 没登记或形状不符，编译期就红
 * - 覆盖面：391 条 / preload 实际使用的 415 个通道，按家族推进；
 *   src/main/__tests__/ipcContract.test.ts 断言每条 key 都是真实通道、
 *   已登记通道不得再被裸 ipcRenderer.invoke 调用、条目数只增不减
 * - 类型来源：res 尽量用 `ReturnType<typeof 真实函数>` 或仓库层导出的类型派生，
 *   而不是在这里手抄一份——手抄副本此前已经把 hotkey spec 的 kind 抄成了 string
 * - 引用主进程类型时的一个坑：只能引「不带 electron/资源依赖」的模块。
 *   `import type` 同样会把被引模块编进 web 程序（typecheck:web），曾因此报
 *   `resources/icon.png?asset` 找不到（已在 src/renderer/src/env.d.ts 补声明兜住）
 */

import type { CoreIpc } from './ipc/core'
import type { PomodoroIpc } from './ipc/pomodoro'
import type { LauncherIpc } from './ipc/launcher'
import type { DataIpc } from './ipc/data'
import type { SystemIpc } from './ipc/system'
import type { AiIpc } from './ipc/ai'

export type {
  RecordingHistory,
  Marker,
  Clip,
  ClipExportOptions,
  ThemeChoice
} from './ipc/contract-types'

/**
 * 全部 IPC 通道的合并视图（key = 通道原文）。
 * 2026-12-02：按家族拆到 ./ipc/*.ts，这里只做 interface 合并；
 * keyof / 索引访问行为与单文件版本完全一致。
 */
export interface IpcContract
  extends CoreIpc,
    PomodoroIpc,
    LauncherIpc,
    DataIpc,
    SystemIpc,
    AiIpc {}

// ─────────── 录制契约专用类型（递归引用 OK；放置在 IpcContract 之后） ───────────
/**
 * 录制状态取自仓库层的唯一定义。此前这里自己抄了一份字面量并多出一个
 * 'discarded'（那是 SegmentState 的成员，属于 rec_segments 不是 rec_recordings），
 * 两份定义一漂移，渲染端就会拿到永不出现的状态值。
 */
export type RecordingStatus = 'recording' | 'paused' | 'completed' | 'failed' | 'recovered'

export interface RecordingSummary {
  id: string
  filePath: string
  fileName: string
  durationMs: number
  fileSize: number
  width: number | null
  height: number | null
  fps: number
  hasCamera: boolean
  hasMic: boolean
  hasSystemAudio: boolean
  status: RecordingStatus
  quality: 'low' | 'medium' | 'high' | 'source'
  cursorStyle: 'halo' | 'highlight' | 'click-ring' | null
  startedAt: number
  endedAt: number | null
  recoveredAt: number | null
  thumbnailPath: string | null
  description: string | null
}

export interface RecordingDefaultSettings {
  fps: 30 | 60
  quality: 'low' | 'medium' | 'high' | 'source'
  cursor: 'halo' | 'highlight' | 'click-ring'
  defaultSavePath: string | null
  micDefault: string | null
  systemDefault: string | null
  hasCamera: boolean
  hasMic: boolean
  hasSystemAudio: boolean
}

export type IpcKey = keyof IpcContract
export type IpcRequest<K extends IpcKey> = IpcContract[K]['req']
export type IpcResponse<K extends IpcKey> = IpcContract[K]['res']

/**
 * 注册每个 IPC 通道。
 * 主进程模块用它来声明一个 channel 必须有 req/res 类型。
 */
export interface IpcRegistration<K extends IpcKey = IpcKey> {
  channel: K
  handler: (req: IpcRequest<K>) => Promise<IpcResponse<K>> | IpcResponse<K>
}
