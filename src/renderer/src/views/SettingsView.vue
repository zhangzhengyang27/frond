<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import AppIcon from '@components/AppIcon.vue'
import { DENSITY_VALUES, normalizeDensity, type Density } from '@shared/density'
import { CAPSULE_GLASS_VALUES, normalizeGlass, type CapsuleGlass } from '@shared/capsuleGlass'
import PermissionPanel from '@components/PermissionPanel.vue'
import UBadge from '@components/ui/UBadge.vue'
import UButton from '@components/ui/UButton.vue'
import UProgress from '@components/ui/UProgress.vue'
import USwitch from '@components/ui/USwitch.vue'
import UInput from '@components/ui/UInput.vue'
import USlider from '@components/ui/USlider.vue'
import UOptionPills from '@components/ui/UOptionPills.vue'
import { resetOnboardingState } from '../router'
import { useTheme, type Theme } from '../composables/useTheme'
import { useUserTheme } from '../composables/useUserTheme'
import type { UpdateStatus, UpdateEvent } from '../types/update'
import type { SystemInfo } from '../types/system'
import type { TelemetryMode } from '../types/log'
import LauncherManagePanel from './settings/LauncherManagePanel.vue'
import AISection from './settings/AISection.vue'
import McpSection from './settings/McpSection.vue'
import FocusSection from './settings/FocusSection.vue'
import AutomationsSection from './settings/AutomationsSection.vue'
import CrashReportSection from './settings/CrashReportSection.vue'

// 设置页面标题
document.title = '设置'

const { theme, setTheme, initTheme } = useTheme()
void initTheme()

// embedded：被 SettingsModal 以浮层承载——高度交给宿主、ESC 让位给模态统一处理
const props = defineProps<{ embedded?: boolean }>()

const router = useRouter()

// B57 后续：设置页无返回按钮曾让主窗/独立窗「迷路」在设置态。
// ESC = 有历史就回退；无历史（独立设置窗首屏）就隐藏窗口（Raycast 式）
function handleSettingsEsc(e: KeyboardEvent): void {
  if (props.embedded) return // 模态统一处理 ESC
  if (e.key !== 'Escape') return
  const historyBack = (window.history.state as { back?: string | null } | null)?.back
  if (historyBack != null) {
    void router.back()
  } else {
    void window.api.hideMainWindow()
  }
}

// ── Raycast 风格：左侧分类边栏 ──
interface SettingsSection {
  id: string
  label: string
  icon: string
  /** 额外可搜索关键词（覆盖 label 之外的表述，Raycast 设置搜索式命中） */
  keywords: string[]
}
const sections: SettingsSection[] = [
  {
    id: 'general',
    label: '通用',
    icon: 'ri-settings-3-line',
    keywords: [
      '主题',
      '外观',
      '浅色',
      '深色',
      '跟随系统',
      '权限',
      '麦克风',
      'theme',
      'appearance',
      'permissions'
    ]
  },
  {
    id: 'launcher',
    label: '启动器',
    icon: 'ri-search-eye-line',
    keywords: [
      '快捷键',
      '热键',
      'hotkey',
      'global',
      '唤醒',
      'Alt Space',
      '搜索历史',
      '别名',
      '胶囊'
    ]
  },
  {
    id: 'ai',
    label: 'AI',
    icon: 'ri-sparkling-2-line',
    keywords: [
      '模型',
      '模型预设',
      'api',
      'key',
      '接口',
      'baseurl',
      'token',
      '提示词',
      'temperature',
      '预设'
    ]
  },
  {
    id: 'focus',
    label: '专注',
    icon: 'ri-focus-3-line',
    keywords: [
      '番茄钟',
      '护盾',
      '屏蔽',
      '屏蔽应用',
      '屏蔽网站',
      'shield',
      'pomodoro',
      'focus',
      '网站'
    ]
  },
  {
    id: 'updates',
    label: '更新',
    icon: 'ri-refresh-line',
    keywords: ['update', '自动更新', '版本', 'changelog', 'release']
  },
  {
    id: 'data',
    label: '数据',
    icon: 'ri-database-2-line',
    keywords: ['数据库', 'database', '迁移', 'migration', '备份', '导出', '清空', 'storage']
  },
  {
    id: 'advanced',
    label: '高级',
    icon: 'ri-code-s-slash-line',
    keywords: ['日志', 'log', '遥测', 'telemetry', 'debug', '开发者', '开发模式', '崩溃', 'crash', '诊断', 'issue']
  },
  {
    id: 'about',
    label: '关于',
    icon: 'ri-information-line',
    keywords: ['版本', '开源', 'license', '信息']
  }
]
const activeSection = ref('general')
// 分区组件走 v-if 重建：切到某一页时组件自己 onMounted 重读（崩溃/定时任务都是这口径），
// 父级不再替它们维护「切页刷新」的旁路。
const searchQuery = ref('')

const filteredSections = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return sections
  return sections.filter(
    (s) => s.label.toLowerCase().includes(q) || s.keywords.some((k) => k.toLowerCase().includes(q))
  )
})

// 搜索命中时自动定位到第一个匹配分类；无命中不打断当前停留的分类
watch(searchQuery, () => {
  const hits = filteredSections.value
  if (hits.length > 0 && !hits.some((s) => s.id === activeSection.value)) {
    activeSection.value = hits[0]!.id
  }
})

// 重新开始引导
const onRestartOnboarding = async (): Promise<void> => {
  try {
    await window.api.preferences.resetOnboarding()
  } catch (e) {
    console.debug('[settings] 重置引导失败:', e)
  }
  resetOnboardingState()
  await router.push('/onboarding')
}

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

// 应用版本
const appVersion = ref('—')
const systemInfo = ref<SystemInfo | null>(null)

// ── 专注护盾 ──
// ── AI 配置 ──
/** 外观档位初始化（原 loadAIConfig 顺带读取，AI 分区独立后单独保留） */
async function loadDensityGlassCompact(): Promise<void> {
  try {
    density.value = normalizeDensity(await window.api.preferences.getDensity())
    glass.value = normalizeGlass(await window.api.preferences.getCapsuleGlass())
    compactMode.value = await window.api.preferences.getCompactMode()
  } catch {
    /* 读不到就按默认档显示 */
  }
}

// ── 紧凑模式（P-6⑤）──
const compactMode = ref(false)
async function chooseCompact(on: boolean): Promise<void> {
  compactMode.value = await window.api.preferences.setCompactMode(on)
}

// ── 胶囊玻璃档（P-6）──
const glass = ref<CapsuleGlass>('opaque')
async function chooseGlass(g: CapsuleGlass): Promise<void> {
  glass.value = await window.api.preferences.setCapsuleGlass(g)
}

// ── 列表密度（P-6）──
const density = ref<Density>('comfortable')
async function chooseDensity(d: Density): Promise<void> {
  density.value = await window.api.preferences.setDensity(d)
}

onMounted(() => {
  window.addEventListener('keydown', handleSettingsEsc)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleSettingsEsc)
})

onMounted(async () => {
  try {
    appVersion.value = await window.api.update.getCurrentVersion()
  } catch (e) {
    console.debug('[settings] 取应用版本失败:', e)
  }
  try {
    systemInfo.value = await window.api.system.info()
  } catch (e) {
    console.debug('[settings] 取系统信息失败:', e)
  }
  void loadDensityGlassCompact()
})

const onOpenDataDir = (): void => {
  if (systemInfo.value?.userDataPath) {
    void window.api.system.openPath(systemInfo.value.userDataPath)
  }
}

const onOpenLegacyDir = (): void => {
  if (systemInfo.value?.legacyArchivePath) {
    void window.api.system.openPath(systemInfo.value.legacyArchivePath)
  }
}

// ── 日志 / 反馈 ──
const telemetryMode = ref<TelemetryMode>('local')

onMounted(async () => {
  try {
    telemetryMode.value = await window.api.log.getMode()
  } catch (e) {
    console.debug('[settings] 取遥测模式失败:', e)
  }
})

const telemetryOptions: Array<{
  id: TelemetryMode
  label: string
  description: string
}> = [
  { id: 'local', label: '本地（推荐）', description: '错误日志保存到本机 SQLite，重启可清。' },
  { id: 'off', label: '关闭', description: '只保留内存 ring buffer，重启即清零。' },
  {
    id: 'remote',
    label: '远程（1.0 暂未启用）',
    description: '在本地基础上预留远程通道；当前等同本地。'
  }
]

const onSelectTelemetry = async (id: TelemetryMode): Promise<void> => {
  const prev = telemetryMode.value
  telemetryMode.value = id
  try {
    telemetryMode.value = await window.api.log.setMode(id)
  } catch (e) {
    console.warn('[SettingsView] setMode failed:', e)
    telemetryMode.value = prev
  }
}

const onExportLogs = async (): Promise<void> => {
  try {
    await window.api.log.export()
  } catch (e) {
    console.warn('[SettingsView] export failed:', e)
  }
}

// ── 自动更新 ──
const updateStatus = ref<UpdateStatus>('idle')
const updateVersion = ref<string>('')
const updateProgress = ref<number>(0)
const updateError = ref<string>('')

let unsubscribe: (() => void) | null = null
onMounted(() => {
  unsubscribe = window.api.update.onEvent((e: UpdateEvent) => {
    updateStatus.value = e.status
    updateError.value = e.error ?? ''
    if (e.version) updateVersion.value = e.version
    if (e.progress) updateProgress.value = Math.round(e.progress.percent)
  })
  window.api.update
    .getStatus()
    .then((s) => (updateStatus.value = s))
    .catch((e: unknown) => {
      console.debug('[settings] 取更新状态失败:', e)
    })
})

onBeforeUnmount(() => {
  unsubscribe?.()
})

const onCheckUpdate = async (): Promise<void> => {
  await window.api.update.check()
}

const onDownload = async (): Promise<void> => {
  await window.api.update.download()
}

const onInstall = (): void => {
  void window.api.update.install()
}

const statusText = (s: UpdateStatus): string => {
  switch (s) {
    case 'idle':
      return '未检查'
    case 'checking':
      return '检查中…'
    case 'available':
      return `有可用更新 v${updateVersion.value}`
    case 'manual-available':
      return `新版本 v${updateVersion.value}（未签名版不支持应用内自动更新，打开下载页手动安装）`
    case 'not-available':
      return '已是最新版本'
    case 'downloading':
      return `下载中 ${updateProgress.value}%`
    case 'downloaded':
      return `已下载 v${updateVersion.value}，点击重启安装`
    case 'error':
      return `错误：${updateError.value}`
    default:
      return s
  }
}

const canCheck = (): boolean =>
  updateStatus.value === 'idle' ||
  updateStatus.value === 'not-available' ||
  updateStatus.value === 'error'
const canDownload = (): boolean =>
  updateStatus.value === 'available' || updateStatus.value === 'manual-available'
const canInstall = (): boolean => updateStatus.value === 'downloaded'
</script>

<template>
  <div
    class="FrondSettings flex overflow-hidden bg-surface-2 text-fg-primary"
    :class="embedded ? 'h-full' : 'h-screen'"
  >
    <!-- ═══ 左侧边栏（Raycast 风格）═══ -->
    <aside class="flex w-[200px] shrink-0 flex-col border-r border-line-subtle bg-surface-2">
      <!-- 搜索框 -->
      <div class="p-3">
        <div
          class="flex items-center gap-2 rounded-lg bg-surface-1/60 px-2.5 py-1.5 ring-1 ring-line-subtle"
        >
          <AppIcon icon="ri-search-line" :size="14" class="shrink-0 text-fg-tertiary" />
          <input
            v-model="searchQuery"
            type="text"
            class="flex-1 bg-transparent text-[13px] text-fg-primary placeholder:text-fg-tertiary focus:outline-none"
            placeholder="搜索设置…"
            spellcheck="false"
          />
        </div>
      </div>

      <!-- 分类列表 -->
      <nav class="flex-1 overflow-y-auto px-2 pb-3">
        <button
          v-for="section in filteredSections"
          :key="section.id"
          type="button"
          class="mb-0.5 flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors"
          :class="
            activeSection === section.id
              ? 'bg-brand-500/15 text-brand-500 font-medium'
              : 'text-fg-primary hover:bg-surface-hover'
          "
          @click="activeSection = section.id"
        >
          <AppIcon :icon="section.icon" :size="16" class="shrink-0" />
          <span class="flex-1 truncate">{{ section.label }}</span>
        </button>
        <div v-if="filteredSections.length === 0" class="px-3 py-8 text-center">
          <div class="text-[13px] text-fg-tertiary">没有匹配的设置</div>
          <div class="mt-1 text-[11px] text-fg-tertiary/70">换个关键词试试</div>
        </div>
      </nav>

      <!-- 底部版本信息 -->
      <div class="border-t border-line-subtle px-4 py-3">
        <div class="text-[11px] text-fg-tertiary">Frond v{{ appVersion }}</div>
      </div>
    </aside>

    <!-- ═══ 右侧内容区 ═══ -->
    <main class="flex-1 overflow-y-auto">
      <div class="mx-auto w-full max-w-[720px] px-6 py-8">
        <!-- ═══ 通用 ═══ -->
        <template v-if="activeSection === 'general'">
          <h1 class="mb-1 text-[28px] font-semibold tracking-tight text-fg-primary">通用</h1>
          <p class="mb-8 text-[14px] text-fg-tertiary">外观、界面偏好与系统权限。</p>

          <!-- 外观 -->
          <section class="mb-8">
            <h2 class="mb-3 text-[12px] font-medium uppercase tracking-wider text-fg-tertiary">
              外观
            </h2>
            <div class="overflow-hidden rounded-xl bg-surface-1 ring-1 ring-line-subtle">
              <div class="divide-y divide-line-subtle">
                <button
                  v-for="t in themes"
                  :key="t.id"
                  type="button"
                  class="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-hover"
                  @click="onSelectTheme(t.id)"
                >
                  <div
                    class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-fg-tertiary"
                  >
                    <AppIcon :icon="t.icon" :size="16" />
                  </div>
                  <div class="min-w-0 flex-1">
                    <div class="text-[14px] font-medium text-fg-primary">{{ t.label }}</div>
                    <div class="mt-0.5 text-[12px] text-fg-tertiary">{{ t.description }}</div>
                  </div>
                  <div
                    v-if="theme === t.id"
                    class="flex size-5 shrink-0 items-center justify-center rounded-full bg-brand-500"
                  >
                    <AppIcon icon="ri-check-line" :size="12" class="text-white" />
                  </div>
                </button>
              </div>
            </div>
          </section>

          <!-- 系统权限（批 4 上移自「高级」，P-产品-38：权限受众是普通用户，不该藏在开发者选项里） -->
          <section class="mb-8">
            <h2 class="mb-3 text-[12px] font-medium uppercase tracking-wider text-fg-tertiary">
              系统权限
            </h2>
            <PermissionPanel />
          </section>

          <!-- 主题文件（#12 Phase 2）：userData/themes/*.json，可放多个 -->
          <section class="mb-8">
            <h2 class="mb-3 text-[12px] font-medium uppercase tracking-wider text-fg-tertiary">
              主题文件
            </h2>
            <div class="overflow-hidden rounded-xl bg-surface-1 ring-1 ring-line-subtle">
              <div class="divide-y divide-line-subtle">
                <button
                  v-for="t in userThemeOptions"
                  :key="t.id || 'builtin'"
                  type="button"
                  class="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-hover"
                  @click="onSelectUserTheme(t.id)"
                >
                  <div
                    class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-fg-tertiary"
                  >
                    <AppIcon :icon="t.id ? 'ri-palette-line' : 'ri-brush-line'" :size="16" />
                  </div>
                  <div class="min-w-0 flex-1">
                    <div class="text-[14px] font-medium text-fg-primary">{{ t.name }}</div>
                    <div class="mt-0.5 text-[12px] text-fg-tertiary">
                      {{
                        t.appearance
                          ? `${t.appearance === 'dark' ? '深色' : '浅色'} · 激活时一并切换明暗`
                          : '不注入自定义变量（tokens.css 现状）'
                      }}
                    </div>
                  </div>
                  <div
                    v-if="activeUserTheme === t.id"
                    class="flex size-5 shrink-0 items-center justify-center rounded-full bg-brand-500"
                  >
                    <AppIcon icon="ri-check-line" :size="12" class="text-white" />
                  </div>
                </button>
                <button
                  type="button"
                  class="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-hover"
                  @click="onInstallUserTheme"
                >
                  <div
                    class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-fg-tertiary"
                  >
                    <AppIcon icon="ri-download-line" :size="16" />
                  </div>
                  <div class="min-w-0 flex-1">
                    <div class="text-[14px] font-medium text-fg-primary">导入主题文件…</div>
                    <div class="mt-0.5 text-[12px] text-fg-tertiary">
                      校验通过才安装；未通过的字段会直接指出
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  class="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-hover"
                  @click="openThemesDir"
                >
                  <div
                    class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-fg-tertiary"
                  >
                    <AppIcon icon="ri-folder-open-line" :size="16" />
                  </div>
                  <div class="min-w-0 flex-1">
                    <div class="text-[14px] font-medium text-fg-primary">打开主题目录</div>
                    <div class="mt-0.5 text-[12px] text-fg-tertiary">
                      放入 JSON 后重新打开本页即可列出
                    </div>
                  </div>
                </button>
              </div>
            </div>
            <p
              v-if="rejectedThemes.length"
              class="mt-2 text-[12px] leading-relaxed text-[var(--text-danger)]"
            >
              {{ rejectedThemes.length }} 份未通过校验：{{
                rejectedThemes.map((r) => `${r.file}（${r.error}）`).join('；')
              }}
            </p>
          </section>
        </template>

        <!-- ═══ 启动器 ═══ -->
        <template v-else-if="activeSection === 'launcher'">
          <h1 class="mb-1 text-[28px] font-semibold tracking-tight text-fg-primary">启动器</h1>
          <p class="mb-8 text-[14px] text-fg-tertiary">全局搜索、插件命令与快捷键。</p>

          <!-- 启动器管理面板（2026-10-04 自独立大页 /launcher 迁入，Raycast 式） -->
          <LauncherManagePanel />

          <!-- 结果列表密度（P-6④）：只改行高与间距，字号与图标不跟着缩。
               与「启动器 → 紧凑模式」（P-6⑤，空查询时整窗收成一条栏）是两件事 -->
          <section class="mb-8">
            <h2 class="mb-3 text-[12px] font-medium uppercase tracking-wider text-fg-tertiary">
              结果列表密度
            </h2>
            <div class="overflow-hidden rounded-xl bg-surface-1 ring-1 ring-line-subtle">
              <div class="flex items-center gap-3 px-4 py-3">
                <div class="min-w-0 flex-1">
                  <div class="text-[14px] font-medium text-fg-primary">胶囊里一屏看几条</div>
                  <div class="mt-0.5 text-[12px] text-fg-tertiary">
                    紧凑档把行高从 38px 压到 28px；字号与图标保持原样，避免与详情面板的像素对齐打架
                  </div>
                </div>
                <UOptionPills
                  :model-value="density"
                  size="sm"
                  data-testid="density-picker"
                  class="shrink-0"
                  :options="
                    DENSITY_VALUES.map((d) => ({
                      label: d === 'comfortable' ? '宽松' : '紧凑',
                      value: d,
                      attrs: { 'data-density-opt': d }
                    }))
                  "
                  @update:model-value="chooseDensity"
                />
              </div>
              <div class="flex items-center gap-3 border-t border-line-subtle px-4 py-3">
                <div class="min-w-0 flex-1">
                  <div class="text-[14px] font-medium text-fg-primary">胶囊透明度</div>
                  <div class="mt-0.5 text-[12px] text-fg-tertiary">
                    默认「不透明」与之前完全一致；半透明档让背后的桌面透出来（底色沿用当前主题，
                    深色/浅色自动是各自的半透明玻璃）
                  </div>
                </div>
                <UOptionPills
                  :model-value="glass"
                  size="sm"
                  data-testid="glass-picker"
                  class="shrink-0"
                  :options="
                    CAPSULE_GLASS_VALUES.map((g) => ({
                      label: g === 'opaque' ? '不透明' : g === 'soft' ? '半透明' : '通透',
                      value: g,
                      attrs: { 'data-glass-opt': g }
                    }))
                  "
                  @update:model-value="chooseGlass"
                />
              </div>
              <div class="flex items-center gap-3 border-t border-line-subtle px-4 py-3">
                <div class="min-w-0 flex-1">
                  <div class="text-[14px] font-medium text-fg-primary">紧凑模式</div>
                  <div class="mt-0.5 text-[12px] text-fg-tertiary">
                    没输入时把胶囊收成一条搜索栏。开启后空态那一屏（下一个会议、固定建议、
                    最近搜索）不再显示，打字即恢复完整高度
                  </div>
                </div>
                <USwitch
                  :model-value="compactMode"
                  size="sm"
                  label="紧凑模式"
                  data-compact-toggle
                  @update:model-value="chooseCompact"
                />
              </div>
            </div>
          </section>
        </template>

        <!-- ═══ AI ═══ -->
        <template v-else-if="activeSection === 'ai'">
          <h1 class="mb-1 text-[28px] font-semibold tracking-tight text-fg-primary">AI</h1>
          <p class="mb-8 text-[14px] text-fg-tertiary">
            AI 助手配置。OpenAI 兼容 API，支持 DeepSeek / 通义 / Ollama 等。
          </p>

          <AISection />

          <McpSection />
        </template>

        <!-- ═══ 专注 ═══ -->
        <template v-else-if="activeSection === 'focus'">
          <FocusSection />
        </template>

        <!-- ═══ 更新 ═══ -->
        <template v-else-if="activeSection === 'updates'">
          <h1 class="mb-1 text-[28px] font-semibold tracking-tight text-fg-primary">更新</h1>
          <p class="mb-8 text-[14px] text-fg-tertiary">自动更新与版本管理。</p>

          <section class="mb-8">
            <div class="overflow-hidden rounded-xl bg-surface-1 ring-1 ring-line-subtle">
              <div class="flex items-center gap-3 px-4 py-3">
                <div
                  class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-500/10 text-brand-500"
                >
                  <AppIcon icon="ri-refresh-line" :size="16" />
                </div>
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-2">
                    <span class="text-[14px] font-medium text-fg-primary">自动更新</span>
                    <UBadge
                      v-if="updateStatus === 'available' || updateStatus === 'manual-available'"
                      variant="brand"
                      >可更新</UBadge
                    >
                    <UBadge v-else-if="updateStatus === 'error'" variant="danger">错误</UBadge>
                  </div>
                  <div class="mt-0.5 text-[12px] text-fg-tertiary">
                    {{ statusText(updateStatus) }}
                  </div>
                  <UProgress
                    v-if="updateStatus === 'downloading'"
                    :value="updateProgress"
                    class="mt-2"
                  />
                </div>
                <div class="flex shrink-0 items-center gap-2">
                  <UButton
                    v-if="canCheck()"
                    size="sm"
                    variant="secondary"
                    :loading="updateStatus === 'checking'"
                    @click="onCheckUpdate"
                  >
                    {{ updateStatus === 'checking' ? '检查中…' : '检查更新' }}
                  </UButton>
                  <UButton v-if="canDownload()" size="sm" variant="primary" @click="onDownload">
                    {{ updateStatus === 'manual-available' ? '打开下载页' : '下载' }}
                  </UButton>
                  <UButton v-if="canInstall()" size="sm" variant="primary" @click="onInstall"
                    >重启安装</UButton
                  >
                </div>
              </div>
            </div>
          </section>
        </template>

        <!-- ═══ 数据 ═══ -->
        <template v-else-if="activeSection === 'data'">
          <h1 class="mb-1 text-[28px] font-semibold tracking-tight text-fg-primary">数据</h1>
          <p class="mb-8 text-[14px] text-fg-tertiary">数据存储、迁移与备份。</p>

          <section class="mb-8">
            <div class="overflow-hidden rounded-xl bg-surface-1 ring-1 ring-line-subtle">
              <div class="divide-y divide-line-subtle">
                <!-- 数据目录 -->
                <div class="flex items-center gap-3 px-4 py-3">
                  <div
                    class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-fg-tertiary"
                  >
                    <AppIcon icon="ri-folder-line" :size="16" />
                  </div>
                  <div class="min-w-0 flex-1">
                    <div class="text-[14px] font-medium text-fg-primary">数据目录</div>
                    <div class="truncate font-mono text-[11px] text-fg-tertiary">
                      {{ systemInfo?.userDataPath ?? '—' }}
                    </div>
                  </div>
                  <UButton
                    v-if="systemInfo?.userDataPath"
                    size="sm"
                    variant="ghost"
                    @click="onOpenDataDir"
                    >打开</UButton
                  >
                </div>

                <!-- 旧版数据归档 -->
                <div class="flex items-center gap-3 px-4 py-3">
                  <div
                    class="flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors"
                    :class="
                      systemInfo?.legacyArchivePath
                        ? 'bg-fg-success/10 text-fg-success'
                        : 'bg-surface-2 text-fg-tertiary'
                    "
                  >
                    <AppIcon
                      :icon="
                        systemInfo?.legacyArchivePath ? 'ri-archive-line' : 'ri-archive-stack-line'
                      "
                      :size="16"
                    />
                  </div>
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-2">
                      <span class="text-[14px] font-medium text-fg-primary">旧版数据归档</span>
                      <UBadge v-if="systemInfo?.legacyArchivePath" variant="success">已归档</UBadge>
                      <UBadge v-else-if="systemInfo?.migrationDone === false" variant="neutral"
                        >无需迁移</UBadge
                      >
                    </div>
                    <div class="mt-0.5 truncate font-mono text-[11px] text-fg-tertiary">
                      <template v-if="systemInfo?.legacyArchivePath">{{
                        systemInfo.legacyArchivePath
                      }}</template>
                      <template v-else>无旧数据</template>
                    </div>
                  </div>
                  <UButton
                    v-if="systemInfo?.legacyArchivePath"
                    size="sm"
                    variant="ghost"
                    @click="onOpenLegacyDir"
                    >打开</UButton
                  >
                </div>

                <!-- 数据迁移中心 -->
                <router-link
                  to="/migration"
                  class="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-hover"
                >
                  <div
                    class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-fg-tertiary"
                  >
                    <AppIcon icon="database-2-line" :size="16" />
                  </div>
                  <div class="min-w-0 flex-1">
                    <div class="text-[14px] font-medium text-fg-primary">数据迁移中心</div>
                    <div class="text-[12px] text-fg-tertiary">
                      导入 / 导出 / 备份恢复 / 出厂重置
                    </div>
                  </div>
                  <AppIcon icon="ri-arrow-right-s-line" :size="16" class="text-fg-tertiary" />
                </router-link>
              </div>
            </div>
          </section>
        </template>

        <!-- ═══ 高级 ═══ -->
        <template v-else-if="activeSection === 'advanced'">
          <h1 class="mb-1 text-[28px] font-semibold tracking-tight text-fg-primary">高级</h1>
          <p class="mb-8 text-[14px] text-fg-tertiary">
            日志、遥测与开发者选项。系统权限已移至「通用」。
          </p>

          <AutomationsSection />

          <!-- 日志模式 -->
          <section class="mb-8">
            <h2 class="mb-3 text-[12px] font-medium uppercase tracking-wider text-fg-tertiary">
              日志
            </h2>
            <div class="overflow-hidden rounded-xl bg-surface-1 ring-1 ring-line-subtle">
              <div class="divide-y divide-line-subtle">
                <button
                  v-for="t in telemetryOptions"
                  :key="t.id"
                  type="button"
                  class="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-hover"
                  @click="onSelectTelemetry(t.id)"
                >
                  <div
                    class="flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors"
                    :class="
                      telemetryMode === t.id
                        ? 'bg-brand-500/10 text-brand-500'
                        : 'bg-surface-2 text-fg-tertiary'
                    "
                  >
                    <AppIcon
                      :icon="
                        t.id === 'off'
                          ? 'ri-eye-off-line'
                          : t.id === 'remote'
                            ? 'ri-cloud-line'
                            : 'ri-hard-drive-2-line'
                      "
                      :size="16"
                    />
                  </div>
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-2">
                      <span class="text-[14px] font-medium text-fg-primary">{{ t.label }}</span>
                    </div>
                    <div class="mt-0.5 text-[12px] text-fg-tertiary">{{ t.description }}</div>
                  </div>
                  <div
                    v-if="telemetryMode === t.id"
                    class="flex size-5 shrink-0 items-center justify-center rounded-full bg-brand-500"
                  >
                    <AppIcon icon="ri-check-line" :size="12" class="text-white" />
                  </div>
                </button>
              </div>

              <!-- 导出日志 -->
              <div class="flex items-center gap-3 border-t border-line-subtle px-4 py-3">
                <div
                  class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-fg-tertiary"
                >
                  <AppIcon icon="download-2-line" :size="16" />
                </div>
                <div class="min-w-0 flex-1">
                  <div class="text-[14px] font-medium text-fg-primary">导出日志</div>
                  <div class="text-[12px] text-fg-tertiary">
                    打包最近 500 条日志，便于反馈问题时附上
                  </div>
                </div>
                <UButton size="sm" variant="secondary" @click="onExportLogs">导出</UButton>
              </div>
            </div>
          </section>

          <CrashReportSection />
        </template>

        <!-- ═══ 关于 ═══ -->
        <template v-else-if="activeSection === 'about'">
          <h1 class="mb-1 text-[28px] font-semibold tracking-tight text-fg-primary">关于</h1>
          <p class="mb-8 text-[14px] text-fg-tertiary">版本信息与致谢。</p>

          <section class="mb-8">
            <div class="overflow-hidden rounded-xl bg-surface-1 ring-1 ring-line-subtle">
              <div class="divide-y divide-line-subtle">
                <router-link
                  to="/about"
                  class="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-hover"
                >
                  <div
                    class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-500/10 text-brand-500"
                  >
                    <AppIcon icon="ri-information-line" :size="16" />
                  </div>
                  <div class="min-w-0 flex-1">
                    <div class="text-[14px] font-medium text-fg-primary">关于 Frond</div>
                    <div class="text-[12px] text-fg-tertiary">版本、隐私、致谢</div>
                  </div>
                  <AppIcon icon="ri-arrow-right-s-line" :size="16" class="text-fg-tertiary" />
                </router-link>

                <button
                  type="button"
                  class="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-hover"
                  @click="onRestartOnboarding"
                >
                  <div
                    class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--color-warning)]/10 text-[var(--color-warning)]"
                  >
                    <AppIcon icon="ri-refresh-line" :size="16" />
                  </div>
                  <div class="min-w-0 flex-1">
                    <div class="text-[14px] font-medium text-fg-primary">重新开始引导</div>
                    <div class="text-[12px] text-fg-tertiary">重看首次启动的 4 步引导</div>
                  </div>
                  <AppIcon icon="ri-arrow-right-s-line" :size="16" class="text-fg-tertiary" />
                </button>
              </div>
            </div>
          </section>

          <p class="text-center text-[12px] text-fg-tertiary">
            Frond · v{{ appVersion }} · 本地优先 / 开源
          </p>
        </template>
      </div>
    </main>
  </div>
</template>
