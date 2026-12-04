<template>
  <div class="plugins-center">
    <header class="pc-head">
      <div class="pc-eyebrow">
        <span class="ray-dot"></span>
        Extensions · 插件中心
      </div>
      <div class="pc-head-row">
        <div class="min-w-0">
          <h1 class="pc-title">插件中心</h1>
          <p class="pc-sub">本地优先的扩展坞。开关即时生效，卸载需要二次确认。</p>
        </div>
        <div class="pc-stats">
          <span class="pc-stat"
            ><b>{{ stats.total }}</b> 已装</span
          >
          <span class="pc-stat pc-stat-on"
            ><b>{{ stats.enabled }}</b> 启用</span
          >
          <span v-if="Object.keys(updates).length" class="pc-stat pc-stat-update"
            ><b>{{ Object.keys(updates).length }}</b> 可更新</span
          >
        </div>
      </div>
      <div class="pc-search-row">
        <UInput
          v-model="query"
          size="md"
          placeholder="搜索插件名称 / 描述 / 版本…"
          class="pc-search"
          autofocus
        />
        <kbd class="keycap hidden md:inline-flex">/</kbd>
      </div>
    </header>

    <div class="pc-body">
      <div v-if="loading" class="pc-loading">
        <AppIcon icon="loader-4" :size="18" class="pc-spin" />
        <span>读取插件列表…</span>
      </div>
      <UEmpty
        v-else-if="plugins.length === 0"
        title="还没有安装插件"
        description="从本地文件夹导入（设置 → 启动器 → 从文件夹导入）"
      />
      <UEmpty
        v-else-if="filtered.length === 0"
        title="没有匹配的插件"
        :description="`「${query}」没有命中任何插件，换个关键词试试`"
      />
      <ul v-else class="pc-list" data-testid="plugins-center-list">
        <li
          v-for="row in filtered"
          :key="row.id"
          class="pc-item"
          :class="{ 'is-off': !row.enabled }"
        >
          <div class="pc-icon">
            <AppIcon :icon="row.icon || 'plug-2'" :size="19" />
            <span class="pc-status" :class="row.enabled ? 'is-on' : 'is-off'" />
          </div>
          <div class="pc-info">
            <div class="pc-name">
              <span class="truncate">{{ row.name }}</span>
              <span class="pc-version">v{{ row.version }}</span>
              <span v-if="row.updateVersion" class="pc-badge-update" data-testid="pc-update-badge">
                可更新 v{{ row.updateVersion }}
              </span>
              <span v-if="!row.enabled" class="pc-badge-off">已停用</span>
            </div>
            <div class="pc-desc">{{ row.description || row.id }}</div>
            <div class="pc-meta">
              <span class="pc-origin">{{ originLabel(row.originKind) }}</span>
              <span v-if="row.permissionLabels.length > 0" class="pc-perms">
                {{ row.permissionLabels.join(' · ') }}
              </span>
            </div>
          </div>
          <div class="pc-actions">
            <UButton size="sm" :disabled="!row.enabled" @click="openPlugin(row)">打开</UButton>
            <USwitch
              :model-value="row.enabled"
              size="md"
              :label="row.enabled ? '已启用' : '已停用'"
              @update:model-value="toggleEnabled(row)"
            />
            <UButton
              v-if="row.updateVersion"
              size="sm"
              variant="secondary"
              :loading="updatingId === row.id"
              data-testid="pc-update-btn"
              @click="updatePlugin(row)"
            >
              更新
            </UButton>
            <UButton size="sm" variant="ghost" danger @click="removePlugin(row)">卸载</UButton>
          </div>
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * Frond · 插件中心（独立弹窗页，2026-10-06 重设计）
 *
 * 胶囊搜「插件中心」回车 → 独立沉浸窗（?immersive=1 去壳直落）。
 * 宽窗管理界面：搜索过滤、打开插件、USwitch 启停、卸载走全局 confirm 二次确认。
 * 启停/卸载后主进程推 command-table-changed：本页监听重拉列表，胶囊命令表由
 * LauncherApp 既有监听刷新。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import AppIcon from '@components/AppIcon.vue'
import UButton from '@components/ui/UButton.vue'
import UInput from '@components/ui/UInput.vue'
import USwitch from '@components/ui/USwitch.vue'
import UEmpty from '@components/ui/UEmpty.vue'
import { confirm } from '@composables/useConfirm'
import {
  filterRows,
  sortRows,
  statsOf,
  toRows,
  originLabel,
  type PluginRow
} from './pluginsCenterLogic'

interface InstalledPluginLike {
  id: string
  name: string
  version: string
  description?: string
  enabled: boolean
  icon?: string
  origin?: { kind: string; ref?: string }
  permissions?: string[]
}

const query = ref('')
const loading = ref(true)
const plugins = ref<InstalledPluginLike[]>([])
/** 可更新清单（id → 新版本），来自 launcher:pluginUpdates:list */
const updates = ref<Record<string, string>>({})

const rows = computed<Array<PluginRow & { icon?: string; updateVersion?: string }>>(() =>
  sortRows(toRows(plugins.value)).map((r) => {
    const icon = plugins.value.find((p) => p.id === r.id)?.icon
    const updateVersion = updates.value[r.id]
    return {
      ...r,
      ...(icon !== undefined && { icon }),
      ...(updateVersion !== undefined && { updateVersion })
    }
  })
)
const filtered = computed(() => filterRows(rows.value, query.value))
const stats = computed(() => statsOf(rows.value))

async function refresh(): Promise<void> {
  try {
    plugins.value = (await window.api.launcher.listPlugins()) as InstalledPluginLike[]
  } catch (err) {
    console.warn('PluginsCenterView: list failed', err)
  }
  try {
    const list = await window.api.launcher.pluginUpdatesList()
    const map: Record<string, string> = {}
    for (const u of list) {
      if (u.newVersion) map[u.id] = u.newVersion
    }
    updates.value = map
  } catch {
    // 更新清单拉不到就不显示徽标，不影响列表本身
  } finally {
    loading.value = false
  }
}

const unsubscribe = ref<(() => void) | null>(null)
onMounted(() => {
  void refresh()
  unsubscribe.value = window.api.launcher.onCommandTableChanged(() => {
    void refresh()
  })
})
onBeforeUnmount(() => {
  unsubscribe.value?.()
})

function openPlugin(row: PluginRow): void {
  if (!row.enabled) return
  void window.api.launcher.openPlugin(row.id)
  window.close()
}

async function toggleEnabled(row: PluginRow): Promise<void> {
  try {
    await window.api.launcher.setPluginEnabled(row.id, !row.enabled)
  } catch (err) {
    console.warn('PluginsCenterView: toggle failed', err)
  }
}

const updatingId = ref<string | null>(null)
async function updatePlugin(row: PluginRow): Promise<void> {
  updatingId.value = row.id
  try {
    // 走市场更新通道（含确认 dialog 与「新增权限默认拒绝」问法）；
    // 成功后主进程推 command-table-changed → refresh() 刷新徽标
    await window.api.launcher.marketUpdate(row.id)
  } catch (err) {
    console.warn('PluginsCenterView: update failed', err)
  } finally {
    updatingId.value = null
  }
}

async function removePlugin(row: PluginRow): Promise<void> {
  const ok = await confirm({
    title: `卸载「${row.name}」？`,
    message: '插件的运行副本与偏好数据将一并删除，市场里仍可重新安装。',
    confirmText: '卸载',
    danger: true
  })
  if (!ok) return
  try {
    await window.api.launcher.removePlugin(row.id)
  } catch (err) {
    console.warn('PluginsCenterView: remove failed', err)
  }
}
</script>

<style scoped>
.plugins-center {
  height: 100vh;
  padding: 0;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  overflow: hidden;
  background:
    radial-gradient(620px 260px at 88% -10%, rgba(255, 99, 99, 0.09), transparent 65%),
    radial-gradient(620px 320px at 0% 0%, rgba(85, 179, 255, 0.055), transparent 60%),
    var(--surface-0);
}

.pc-head {
  display: flex;
  flex-direction: column;
  gap: 12px;
  flex-shrink: 0;
  padding: 22px 22px 16px;
  border-bottom: 1px solid var(--border-subtle);
  background: color-mix(in srgb, var(--surface-0) 72%, transparent);
  backdrop-filter: blur(20px);
}

.pc-eyebrow {
  display: flex;
  align-items: center;
  gap: 7px;
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--text-muted);
}

.pc-head-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.pc-title {
  margin: 0;
  font-size: 27px;
  font-weight: 600;
  line-height: 1.1;
  letter-spacing: -0.02em;
  color: var(--text-primary);
}

.pc-sub {
  margin: 6px 0 0;
  font-size: 11px;
  line-height: 1.55;
  color: var(--text-muted);
}

.pc-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  justify-content: flex-end;
}

.pc-stat {
  display: inline-flex;
  height: 24px;
  align-items: center;
  gap: 4px;
  border: 1px solid var(--border-subtle);
  border-radius: 999px;
  padding: 0 8px;
  background: var(--surface-1);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  white-space: nowrap;
}

.pc-stat b {
  color: var(--text-primary);
  font-size: 10px;
  font-weight: 600;
}

.pc-stat-on b {
  color: var(--ray-green);
}

.pc-stat-update {
  border-color: color-mix(in srgb, var(--ray-red) 30%, transparent);
  background: var(--ray-red-soft);
}

.pc-stat-update b {
  color: var(--ray-red-text);
}

.pc-search-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.pc-search {
  flex: 1;
}

.pc-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 14px 18px 18px;
}

.pc-loading {
  padding: 52px 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-size: 12px;
  color: var(--text-secondary);
}

.pc-spin {
  animation: pc-spin 0.9s linear infinite;
}

@keyframes pc-spin {
  to {
    transform: rotate(360deg);
  }
}

.pc-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pc-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 12px 12px 13px;
  border: 1px solid var(--border-subtle);
  border-radius: 11px;
  background: color-mix(in srgb, var(--surface-1) 92%, transparent);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.035);
  transition:
    border-color 0.15s ease,
    background 0.15s ease;
}

.pc-item:hover {
  border-color: var(--border-strong);
  background: var(--surface-1);
}

.pc-item.is-off {
  opacity: 0.78;
}

.pc-icon {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border: 1px solid var(--border-subtle);
  border-radius: 9px;
  background: linear-gradient(135deg, rgba(255, 255, 255, 0.06), transparent 60%), var(--surface-2);
  color: var(--text-secondary);
  flex-shrink: 0;
}

.pc-status {
  position: absolute;
  right: -2px;
  bottom: -2px;
  width: 8px;
  height: 8px;
  border: 2px solid var(--surface-1);
  border-radius: 999px;
}

.pc-status.is-on {
  background: var(--ray-green);
  box-shadow: 0 0 8px color-mix(in srgb, var(--ray-green) 55%, transparent);
}

.pc-status.is-off {
  background: var(--text-muted);
}

.pc-info {
  flex: 1;
  min-width: 0;
}

.pc-name {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
}

.pc-version {
  flex: 0 0 auto;
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 400;
  color: var(--text-muted);
}

.pc-badge-off {
  flex: 0 0 auto;
  border: 1px solid var(--border-default);
  border-radius: 999px;
  padding: 1px 6px;
  font-size: 9px;
  color: var(--text-muted);
}

.pc-badge-update {
  flex: 0 0 auto;
  border: 1px solid color-mix(in srgb, var(--ray-red) 38%, transparent);
  border-radius: 999px;
  padding: 1px 6px;
  background: var(--ray-red-soft);
  font-family: var(--font-mono);
  font-size: 9px;
  color: var(--ray-red-text);
}

.pc-desc {
  margin-top: 3px;
  font-size: 11px;
  line-height: 1.5;
  color: var(--text-secondary);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.pc-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
}

.pc-origin,
.pc-perms {
  border: 1px solid var(--border-subtle);
  border-radius: 999px;
  padding: 1px 6px;
  background: var(--surface-0);
  font-family: var(--font-mono);
  font-size: 8px;
  color: var(--text-muted);
}

.pc-actions {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-shrink: 0;
}

@media (max-width: 560px) {
  .pc-head-row {
    flex-direction: column;
  }

  .pc-stats {
    justify-content: flex-start;
  }

  .pc-actions {
    flex-wrap: wrap;
    justify-content: flex-end;
    max-width: 150px;
  }
}
</style>
