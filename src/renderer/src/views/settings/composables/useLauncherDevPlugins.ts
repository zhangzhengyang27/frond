import { ref } from 'vue'
import type { useToast } from '@composables/useToast'

/**
 * 设置 · 启动器「开发插件」通道（C3-5，2026-12-02 自 LauncherManagePanel.vue 抽出）
 *
 * 这些方法需要配套的 preload 绑定（清单见 docs/PLUGIN_DEVELOPMENT.md「开发模式」）。
 * 绑定就绪前 window.api.launcher 上不存在对应方法，这里统一 cast + 存在性守卫，
 * 运行时行为与既有 window.api.launcher 方法完全一致。
 */
interface MarketUpdateResult {
  success: boolean
  error?: string
  plugin?: { id: string; name?: string; version?: string }
}

export interface DevPluginRow {
  pluginId: string
  sourceDir: string
  autoReload: boolean
  name?: string
  version?: string
  installed: boolean
  sourceExists: boolean
  manifestValid: boolean
}

interface DevPluginsApi {
  devPluginsList: () => Promise<DevPluginRow[]>
  devPluginsAdd: (dir: string) => Promise<{
    ok: boolean
    error?: string
    plugin?: { id: string; name: string; version?: string }
  }>
  devPluginsRemove: (pluginId: string) => Promise<{ ok: boolean; error?: string }>
  devPluginsSetAutoReload: (
    pluginId: string,
    autoReload: boolean
  ) => Promise<{ ok: boolean; error?: string }>
  devPluginsReload: (pluginId: string) => Promise<{
    ok: boolean
    error?: string
    plugin?: { id: string; name: string; version?: string }
  }>
  marketUpdate: (entryId: string) => Promise<MarketUpdateResult>
  /** 主进程推送：watcher 自动重装结果（成功/失败），用于 toast 与列表刷新 */
  onDevPluginsChanged: (
    cb: (payload: {
      kind: 'added' | 'removed' | 'reloaded' | 'error'
      pluginId: string
      name?: string
      error?: string
    }) => void
  ) => () => void
}

/** devPlugins 绑定是否可用（旧 preload 上方法不存在 → 返回 null，界面降级为不可用） */
function devChannels(): DevPluginsApi | null {
  const api = window.api.launcher as unknown as Partial<DevPluginsApi>
  return typeof api.devPluginsList === 'function' ? (api as DevPluginsApi) : null
}

export interface LauncherDevPluginsDeps {
  refreshPlugins: () => Promise<void>
  toast: ReturnType<typeof useToast>
}

export function useLauncherDevPlugins(deps: LauncherDevPluginsDeps) {
  const devPlugins = ref<DevPluginRow[]>([])
  const devAdding = ref(false)
  const devReloadingId = ref<string | null>(null)
  let offDevChanged: (() => void) | null = null

  async function refreshDevPlugins(): Promise<void> {
    const api = devChannels()
    if (!api) return
    try {
      devPlugins.value = await api.devPluginsList()
    } catch {
      /* 读取失败保持空 */
    }
  }

  async function onAddDevPlugin(): Promise<void> {
    const api = devChannels()
    if (!api) {
      deps.toast.error('开发者通道未就绪', { description: '需要包含 devPlugins 绑定的 preload' })
      return
    }
    devAdding.value = true
    try {
      // 目录选择复用管理页「从文件夹导入」的既有 dialog 通道
      const picked = await window.api.launcher.selectPluginFolder()
      if (!picked.success || !picked.dirPath) return
      const result = await api.devPluginsAdd(picked.dirPath)
      if (result.ok) {
        deps.toast.success(`已注册开发目录：${result.plugin?.name ?? result.plugin?.id ?? ''}`)
        await Promise.all([deps.refreshPlugins(), refreshDevPlugins()])
      } else {
        deps.toast.error('注册失败', { description: result.error })
      }
    } catch (error) {
      deps.toast.error('注册失败', { description: (error as Error).message })
    } finally {
      devAdding.value = false
    }
  }

  async function onDevAutoReload(d: DevPluginRow, autoReload: boolean): Promise<void> {
    const api = devChannels()
    if (!api) return
    const result = await api.devPluginsSetAutoReload(d.pluginId, autoReload)
    if (result.ok) {
      await refreshDevPlugins()
    } else {
      deps.toast.error('设置失败', { description: result.error })
      await refreshDevPlugins()
    }
  }

  async function onDevReload(d: DevPluginRow): Promise<void> {
    const api = devChannels()
    if (!api) return
    devReloadingId.value = d.pluginId
    try {
      const result = await api.devPluginsReload(d.pluginId)
      if (result.ok) {
        deps.toast.success(`已重载 ${result.plugin?.name ?? d.name ?? d.pluginId}`)
        await Promise.all([deps.refreshPlugins(), refreshDevPlugins()])
      } else {
        deps.toast.error('重载失败', { description: result.error })
      }
    } catch (error) {
      deps.toast.error('重载失败', { description: (error as Error).message })
    } finally {
      devReloadingId.value = null
    }
  }

  async function onDevRemove(d: DevPluginRow): Promise<void> {
    const api = devChannels()
    if (!api) return
    // 语义：移除 = 解除开发跟踪（停 watcher + 删配置），插件本体保留已安装；
    // 需要卸载时用「已安装插件」区的卸载按钮
    const result = await api.devPluginsRemove(d.pluginId)
    if (result.ok) {
      deps.toast.success(`已移除开发跟踪：${d.name || d.pluginId}（插件保留已安装）`)
      await refreshDevPlugins()
    } else {
      deps.toast.error('移除失败', { description: result.error })
    }
  }

  /** 注册 watcher 热重载推送（成功/失败 → toast + 列表刷新） */
  function mountDevPluginWatcher(): void {
    const devApi = devChannels()
    if (!devApi || typeof devApi.onDevPluginsChanged !== 'function') return
    offDevChanged = devApi.onDevPluginsChanged((payload) => {
      if (payload.kind === 'reloaded') {
        deps.toast.success(`已热重载 ${payload.name || payload.pluginId}`)
      } else if (payload.kind === 'error') {
        deps.toast.error(`热重载失败：${payload.name || payload.pluginId}`, {
          description: payload.error
        })
      }
      void deps.refreshPlugins()
      void refreshDevPlugins()
    })
  }

  function unmountDevPluginWatcher(): void {
    offDevChanged?.()
    offDevChanged = null
  }

  return {
    devPlugins,
    devAdding,
    devReloadingId,
    refreshDevPlugins,
    onAddDevPlugin,
    onDevAutoReload,
    onDevReload,
    onDevRemove,
    mountDevPluginWatcher,
    unmountDevPluginWatcher
  }
}
