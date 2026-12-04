<script setup lang="ts">
import AppIcon from '@components/AppIcon.vue'
import PermissionPanel from '@components/PermissionPanel.vue'
import { useTheme, type Theme } from '@composables/useTheme'
import { useUserTheme } from '@composables/useUserTheme'

defineProps<{ appVersion: string }>()

const { theme, setTheme } = useTheme()

const themes: Array<{ id: Theme; label: string; description: string; icon: string }> = [
  { id: 'light', label: '浅色', description: '始终使用浅色界面', icon: 'ri-sun-line' },
  { id: 'dark', label: '深色', description: '始终使用深色界面', icon: 'ri-moon-line' },
  { id: 'auto', label: '跟随系统', description: '随 macOS / Windows 切换', icon: 'ri-macbook-line' }
]

const onSelectTheme = async (id: Theme): Promise<void> => {
  await setTheme(id)
}

// ── 用户主题文件（#12 Phase 2：userData/themes/*.json）──
const {
  options: userThemeOptions,
  activeId: activeUserTheme,
  rejected: rejectedThemes,
  setActive: setActiveUserTheme,
  install: installUserTheme,
  openThemesDir
} = useUserTheme()

const onSelectUserTheme = async (id: string): Promise<void> => {
  const target = userThemeOptions.value.find((o) => o.id === id)
  const res = await setActiveUserTheme(id)
  if (!res.ok) return
  // 主题自带 appearance：激活时把明暗一起切过去，否则深色主题配在亮底上会花
  if (target?.appearance && target.appearance !== theme.value) await setTheme(target.appearance)
}

const onInstallUserTheme = async (): Promise<void> => {
  await installUserTheme()
}
</script>

<template>
  <div>
    <header class="settings-page-head">
      <div class="settings-eyebrow">
        <span class="ray-dot"></span>
        General · 通用
      </div>
      <h1 class="text-fg-primary">通用</h1>
      <p>外观、界面偏好与系统权限。所有设置即时生效，不需要重启。</p>
      <div class="settings-meta">
        <span class="settings-meta-pill">
          <AppIcon icon="ri-computer-line" :size="12" />
          本机
        </span>
        <span class="settings-meta-pill">
          <AppIcon icon="ri-command-line" :size="12" />
          ⌘K 搜索命令
        </span>
        <span class="settings-meta-pill">
          <span class="size-1.5 rounded-full bg-[var(--ray-green)]"></span>
          v{{ appVersion }}
        </span>
      </div>
    </header>

    <!-- 外观：三张可视化主题卡，不再是一列文字 -->
    <section class="settings-card settings-card-wide" data-testid="settings-card">
      <div class="settings-card-head">
        <div>
          <h2>外观</h2>
          <p>选择 Frond 的明暗基底；Raycast Atelier 是当前默认语言。</p>
        </div>
        <span class="settings-chip">Appearance</span>
      </div>
      <div class="theme-grid">
        <button
          v-for="t in themes"
          :key="t.id"
          type="button"
          class="theme-tile"
          :class="[`theme-tile-${t.id}`, { 'is-active': theme === t.id }]"
          @click="onSelectTheme(t.id)"
        >
          <div class="theme-preview" aria-hidden="true">
            <span class="theme-preview-rail"></span>
            <span class="theme-preview-body">
              <i class="theme-preview-title"></i>
              <i class="theme-preview-line w-4/5"></i>
              <i class="theme-preview-line w-2/3"></i>
              <span class="theme-preview-row"> <b></b><b></b><b></b> </span>
            </span>
            <span v-if="t.id === 'auto'" class="theme-preview-split"></span>
          </div>
          <div class="theme-tile-foot">
            <span class="theme-tile-icon">
              <AppIcon :icon="t.icon" :size="14" />
            </span>
            <span class="min-w-0 flex-1 text-left">
              <span class="block text-[13px] font-medium text-fg-primary">{{ t.label }}</span>
              <span class="mt-0.5 block truncate text-[11px] text-fg-muted">{{
                t.description
              }}</span>
            </span>
            <span v-if="theme === t.id" class="theme-check">
              <AppIcon icon="check-line" :size="11" />
            </span>
          </div>
        </button>
      </div>
    </section>

    <div class="settings-two-col">
      <!-- 系统权限（批 4 上移自「高级」，P-产品-38：权限受众是普通用户，不该藏在开发者选项里） -->
      <section class="settings-card">
        <div class="settings-card-head">
          <div>
            <h2>系统权限</h2>
            <p>用到时才申请；当前系统不需要的项会标明。</p>
          </div>
          <span class="settings-chip">Permissions</span>
        </div>
        <PermissionPanel />
      </section>

      <!-- 主题文件（#12 Phase 2）：userData/themes/*.json，可放多个 -->
      <section class="settings-card">
        <div class="settings-card-head">
          <div>
            <h2>主题文件</h2>
            <p>导入 JSON 覆盖 token；校验通过才会安装。</p>
          </div>
          <span class="settings-chip">Themes</span>
        </div>
        <div class="settings-list">
          <button
            v-for="t in userThemeOptions"
            :key="t.id || 'builtin'"
            type="button"
            class="settings-list-row"
            @click="onSelectUserTheme(t.id)"
          >
            <span class="settings-row-icon">
              <AppIcon :icon="t.id ? 'ri-palette-line' : 'ri-brush-line'" :size="15" />
            </span>
            <span class="min-w-0 flex-1">
              <span class="block text-[12px] font-medium text-fg-primary">{{ t.name }}</span>
              <span class="mt-0.5 block truncate text-[10px] text-fg-muted">
                {{
                  t.appearance
                    ? `${t.appearance === 'dark' ? '深色' : '浅色'} · 激活时一并切换明暗`
                    : '不注入自定义变量（tokens.css 现状）'
                }}
              </span>
            </span>
            <span v-if="activeUserTheme === t.id" class="theme-check">
              <AppIcon icon="check-line" :size="11" />
            </span>
          </button>
          <button type="button" class="settings-list-row" @click="onInstallUserTheme">
            <span class="settings-row-icon">
              <AppIcon icon="ri-download-line" :size="15" />
            </span>
            <span class="min-w-0 flex-1">
              <span class="block text-[12px] font-medium text-fg-primary">导入主题文件…</span>
              <span class="mt-0.5 block truncate text-[10px] text-fg-muted"
                >未通过的字段会直接指出</span
              >
            </span>
            <AppIcon icon="arrow-right-s-line" :size="14" class="text-fg-muted" />
          </button>
          <button type="button" class="settings-list-row" @click="openThemesDir">
            <span class="settings-row-icon">
              <AppIcon icon="ri-folder-open-line" :size="15" />
            </span>
            <span class="min-w-0 flex-1">
              <span class="block text-[12px] font-medium text-fg-primary">打开主题目录</span>
              <span class="mt-0.5 block truncate text-[10px] text-fg-muted"
                >放入 JSON 后重开本页即可列出</span
              >
            </span>
            <AppIcon icon="arrow-right-s-line" :size="14" class="text-fg-muted" />
          </button>
        </div>
        <p v-if="rejectedThemes.length" class="mt-2 text-[11px] leading-relaxed text-danger">
          {{ rejectedThemes.length }} 份未通过校验：{{
            rejectedThemes.map((r) => `${r.file}（${r.error}）`).join('；')
          }}
        </p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.settings-page-head {
  margin-bottom: 26px;
}

.settings-eyebrow {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 10px;
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--text-muted);
}

.settings-page-head h1 {
  margin: 0;
  font-size: 31px;
  font-weight: 600;
  line-height: 1.12;
  letter-spacing: -0.02em;
}

.settings-page-head p {
  margin: 8px 0 0;
  max-width: 620px;
  font-size: 12px;
  line-height: 1.65;
  color: var(--text-muted);
}

.settings-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 14px;
}

.settings-meta-pill {
  display: inline-flex;
  height: 23px;
  align-items: center;
  gap: 5px;
  border: 1px solid var(--border-subtle);
  border-radius: 999px;
  padding: 0 8px;
  background: color-mix(in srgb, var(--surface-1) 70%, transparent);
  color: var(--text-tertiary);
  font-family: var(--font-mono);
  font-size: 9px;
}

.settings-card {
  border: 1px solid var(--border-subtle);
  border-radius: 14px;
  padding: 18px;
  background: color-mix(in srgb, var(--surface-1) 92%, transparent);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.04),
    0 10px 26px rgba(0, 0, 0, 0.1);
}

.settings-card-wide {
  margin-bottom: 16px;
}

.settings-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.settings-card-head h2 {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: var(--text-primary);
}

.settings-card-head p {
  margin: 4px 0 0;
  font-size: 10px;
  line-height: 1.5;
  color: var(--text-muted);
}

.settings-chip {
  flex: 0 0 auto;
  border: 1px solid var(--border-subtle);
  border-radius: 999px;
  padding: 3px 7px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.settings-two-col {
  display: grid;
  grid-template-columns: minmax(0, 1.12fr) minmax(0, 0.88fr);
  gap: 16px;
  align-items: start;
}

.theme-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.theme-tile {
  min-width: 0;
  border: 1px solid var(--border-subtle);
  border-radius: 10px;
  padding: 7px;
  background: var(--surface-0);
  text-align: left;
  transition:
    border-color 140ms ease,
    transform 140ms ease,
    box-shadow 140ms ease;
}

.theme-tile:hover {
  transform: translateY(-1px);
  border-color: var(--border-strong);
}

.theme-tile.is-active {
  border-color: color-mix(in srgb, var(--ray-red) 62%, transparent);
  box-shadow:
    0 0 0 1px var(--ray-red-soft),
    0 10px 24px rgba(255, 99, 99, 0.1);
}

.theme-preview {
  position: relative;
  height: 78px;
  overflow: hidden;
  border: 1px solid var(--border-subtle);
  border-radius: 7px;
  background: rgb(255 247 247);
}

.theme-preview-rail {
  position: absolute;
  inset: 0 auto 0 0;
  width: 23%;
  border-right: 1px solid rgba(29, 21, 21, 0.08);
  background: rgba(245, 237, 237, 0.95);
}

.theme-preview-body {
  position: absolute;
  inset: 12px 8px 8px 29%;
  display: flex;
  flex-direction: column;
  gap: 5px;
  border: 1px solid rgba(29, 21, 21, 0.08);
  border-radius: 5px;
  padding: 8px;
  background: rgb(245 237 237);
}

.theme-preview-title,
.theme-preview-line {
  display: block;
  height: 4px;
  border-radius: 999px;
  background: rgba(29, 21, 21, 0.16);
}

.theme-preview-title {
  width: 44%;
  height: 6px;
  background: rgba(211, 0, 0, 0.68);
}

.theme-preview-line {
  height: 3px;
  background: rgba(29, 21, 21, 0.09);
}

.theme-preview-row {
  display: flex;
  gap: 4px;
  margin-top: auto;
}

.theme-preview-row b {
  display: block;
  height: 13px;
  flex: 1;
  border-radius: 3px;
  background: rgba(211, 0, 0, 0.14);
}

.theme-tile-dark .theme-preview {
  border-color: rgba(255, 255, 255, 0.08);
  background: rgb(7 8 10);
}

.theme-tile-dark .theme-preview-rail {
  border-right-color: rgba(255, 255, 255, 0.07);
  background: rgb(16 17 17);
}

.theme-tile-dark .theme-preview-body {
  border-color: rgba(255, 255, 255, 0.08);
  background: rgb(27 28 30);
}

.theme-tile-dark .theme-preview-line {
  background: rgba(255, 255, 255, 0.14);
}

.theme-tile-dark .theme-preview-row b {
  background: rgba(85, 179, 255, 0.18);
}

.theme-tile-auto .theme-preview {
  background: linear-gradient(90deg, rgb(255 247 247) 0 50%, rgb(7 8 10) 50% 100%);
}

.theme-tile-auto .theme-preview-rail {
  background: linear-gradient(90deg, rgb(245 237 237) 0 50%, rgb(16 17 17) 50% 100%);
}

.theme-tile-auto .theme-preview-body {
  border-color: rgba(120, 120, 120, 0.22);
  background: linear-gradient(90deg, rgb(245 237 237) 0 50%, rgb(27 28 30) 50% 100%);
}

.theme-preview-split {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  width: 1px;
  background: rgba(255, 255, 255, 0.28);
}

.theme-tile-foot {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 8px 1px 1px;
}

.theme-tile-icon {
  display: inline-flex;
  width: 24px;
  height: 24px;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  background: var(--surface-1);
  color: var(--text-secondary);
}

.theme-check {
  display: inline-flex;
  width: 18px;
  height: 18px;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  background: var(--ray-red);
  color: rgb(255 255 255);
  box-shadow: 0 0 10px var(--ray-red-soft);
}

.settings-list {
  display: flex;
  flex-direction: column;
}

.settings-list-row {
  display: flex;
  align-items: center;
  gap: 9px;
  border-top: 1px solid var(--border-subtle);
  padding: 9px 4px;
  text-align: left;
  transition: background 120ms ease;
}

.settings-list-row:first-child {
  border-top: 0;
}

.settings-list-row:hover {
  background: var(--surface-hover);
}

.settings-row-icon {
  display: inline-flex;
  width: 28px;
  height: 28px;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--border-subtle);
  border-radius: 7px;
  background: var(--surface-0);
  color: var(--text-tertiary);
}

@media (max-width: 900px) {
  .settings-two-col {
    grid-template-columns: minmax(0, 1fr);
  }

  .theme-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 760px) {
  .theme-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .theme-preview {
    height: 68px;
  }
}
</style>
