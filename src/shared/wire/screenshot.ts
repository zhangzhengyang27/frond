/**
 * 截图 / 窗口切换线格式类型（N6）。
 *
 * 注意与 `wire/system.ts` 的无障碍 `WindowInfo` 区分：本类型是截图源窗口，
 * 带缩略图与逻辑像素 bounds。
 */

export interface ScreenshotWindowInfo {
  id: string
  name: string
  thumbnail: string
  bounds: {
    x: number
    y: number
    width: number
    height: number
  }
}
