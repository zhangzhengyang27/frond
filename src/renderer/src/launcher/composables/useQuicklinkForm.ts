/**
 * Frond · Quicklink 表单提交（C3 第三刀，2026-12-02 自 LauncherApp.vue 抽出）
 *
 * 保存成功后回到根页并立刻搜出刚添加的链接（Raycast 的 submit-then-find），
 * 校验失败则留在表单——两条分支都不该散落在启动器主体里。
 */
import type { Ref } from 'vue'

export interface QuicklinkFormDeps {
  loadDynamicCommands: () => Promise<void>
  popPage: () => void
  query: Ref<string>
}

export function useQuicklinkForm(deps: QuicklinkFormDeps) {
  /** Quicklink 表单提交（M5.2 Form 基元）：保存后提示并返回 */
  async function saveQuicklinkForm(values: Record<string, string | boolean>): Promise<void> {
    const name = String(values.name ?? '').trim()
    const url = String(values.url ?? '').trim()
    if (!name || !/^https?:\/\//.test(url)) {
      // 校验失败：留在表单（焦点本就在表单字段，用户可直接修正）
      return
    }
    try {
      const list = (await window.api.launcher.quicklinksList()) as Array<{
        id: string
        name: string
        url: string
      }>
      list.push({ id: `ql-${Date.now().toString(36)}`, name, url })
      await window.api.launcher.quicklinksSave(list)
      await deps.loadDynamicCommands()
      deps.popPage()
      deps.query.value = name // 搜出刚添加的链接（Raycast 提交后可见结果）
    } catch {
      /* 保存失败留在表单 */
    }
  }

  return { saveQuicklinkForm }
}
