import { ref } from 'vue'
import { confirm } from '@composables/useConfirm'
import type { useToast } from '@composables/useToast'

/**
 * 设置 · 启动器 WebDAV 同步（C3-5，2026-12-02 自 LauncherManagePanel.vue 抽出）
 *
 * 脱敏回传（B40）：hasPassword 由主进程标注（口令恒为空串），占位提示用；
 * 留空保存 = 保持原值。
 */
export function useLauncherSync(deps: { toast: ReturnType<typeof useToast> }) {
  const syncForm = ref<{
    url: string
    username: string
    password: string
    remoteDir: string
    hasPassword?: boolean
  }>({ url: '', username: '', password: '', remoteDir: '/frond-launcher', hasPassword: false })
  const syncTesting = ref(false)
  const syncBacking = ref(false)
  const syncRestoring = ref(false)

  async function loadSyncConfig(): Promise<void> {
    try {
      syncForm.value = await window.api.launcher.syncGetConfig()
    } catch {
      /* 配置读取失败保持默认 */
    }
  }

  async function onSyncSaveAndBackup(): Promise<void> {
    syncBacking.value = true
    try {
      await window.api.launcher.syncSetConfig({ ...syncForm.value })
      const result = await window.api.launcher.syncBackup()
      if (result.ok) {
        deps.toast.success(`备份成功（${result.count ?? 0} 条数据）`)
      } else {
        deps.toast.error('备份失败', { description: result.error })
      }
    } finally {
      syncBacking.value = false
    }
  }

  async function onSyncTest(): Promise<void> {
    syncTesting.value = true
    try {
      const result = await window.api.launcher.syncTest({ ...syncForm.value })
      if (result.ok) {
        deps.toast.success('连接成功')
      } else {
        deps.toast.error('连接失败', { description: result.error })
      }
    } finally {
      syncTesting.value = false
    }
  }

  async function onSyncRestore(): Promise<void> {
    const ok = await confirm({
      title: '恢复云端快照？',
      message: '将用云端快照覆盖本地全部插件数据。',
      confirmText: '恢复',
      danger: true
    })
    if (!ok) return
    syncRestoring.value = true
    try {
      const result = await window.api.launcher.syncRestore()
      if (result.ok) {
        deps.toast.success(`恢复成功（${result.count ?? 0} 条数据）`)
      } else {
        deps.toast.error('恢复失败', { description: result.error })
      }
    } finally {
      syncRestoring.value = false
    }
  }

  return {
    syncForm,
    syncTesting,
    syncBacking,
    syncRestoring,
    loadSyncConfig,
    onSyncSaveAndBackup,
    onSyncTest,
    onSyncRestore
  }
}
