<script setup lang="ts">
/**
 * 设置 · 定时任务分区（C3 后续，2026-12-02 自 SettingsView.vue 抽出）
 *
 * cron 按本机本地时间判定，动作面只留无人值守说得通的几类。
 */
import { onMounted, ref } from 'vue'
import { ownerPluginId } from '@shared/automation'
import type { DigestRunSummary, DigestSource } from '@shared/automation'
import UButton from '@components/ui/UButton.vue'
import USwitch from '@components/ui/USwitch.vue'
import UTextarea from '@components/ui/UTextarea.vue'

// ── Automations（P-4④）──
type AutomationView = Awaited<ReturnType<typeof window.api.ai.automationList>>[number]
const autoTasks = ref<AutomationView[]>([])
const autoJson = ref('[]')
const autoMsg = ref('')
const autoBusyId = ref<string | null>(null)
const lastDigest = ref<DigestRunSummary | null>(null)

const DIGEST_SOURCE_LABEL: Record<DigestSource, string> = {
  calendar: '日程',
  reminders: '提醒',
  focus: '专注',
  notes: '笔记'
}
const DIGEST_SOURCE_PAGE: Record<DigestSource, 'schedule' | 'reminders' | 'focusStats' | 'notes'> =
  {
    calendar: 'schedule',
    reminders: 'reminders',
    focus: 'focusStats',
    notes: 'notes'
  }

/** 来源不是装饰：点一下打开对应第一方页面，用户能核对简报里的数字 */
function openDigestSource(source: DigestSource): void {
  window.api.launcher.openFirstParty(DIGEST_SOURCE_PAGE[source])
}

async function loadLastDigest(): Promise<void> {
  try {
    lastDigest.value = await window.api.ai.automationLastDigest()
  } catch {
    lastDigest.value = null
  }
}

async function loadAutomations(): Promise<void> {
  try {
    autoTasks.value = await window.api.ai.automationList()
    autoJson.value = JSON.stringify(
      autoTasks.value.map((t) => ({
        id: t.id,
        label: t.label,
        cron: t.cron,
        enabled: t.enabled,
        action: t.action
      })),
      null,
      2
    )
  } catch {
    autoMsg.value = '读取定时任务失败'
  }
}

async function saveAutomations(): Promise<void> {
  autoMsg.value = ''
  let parsed: unknown
  try {
    parsed = JSON.parse(autoJson.value)
  } catch (error) {
    autoMsg.value = `JSON 不合法：${(error as Error).message}`
    return
  }
  const res = await window.api.ai.automationSave(parsed)
  autoMsg.value =
    res.rejected.length > 0
      ? `已保存 ${res.tasks.length} 条，拒绝 ${res.rejected.length} 条：` +
        res.rejected.map((r) => `第 ${r.index + 1} 条 ${r.reason}`).join('；')
      : `已保存 ${res.tasks.length} 条`
  autoTasks.value = res.tasks
}

/** 任务归属（只认 `plugin:<id>` 这一种形态，认不出的不当用户的任务来标） */
function automationOwner(t: AutomationView): string {
  const id = ownerPluginId(t.owner)
  return id ? `来自插件 ${id}` : ''
}

/**
 * 动作那一栏的文案。插件命令要单独写：宿主只能看到「投递到了插件」，
 * 插件里那条命令跑成什么样看不到——写「成功」是替插件撒的谎。
 */
function automationActionLabel(t: AutomationView): string {
  const a = t.action
  if (a.type === 'plugin') return `插件命令 ${'cmd' in a ? a.cmd : ''}`.trim()
  if (a.type === 'aiDigest') {
    const template =
      a.template === 'morning'
        ? '今日简报'
        : a.template === 'evening'
          ? '今日复盘'
          : a.template === 'weekly'
            ? '本周回顾'
            : '自定义简报'
    return `${template} → ${a.output === 'note' ? '笔记' : '通知'}${a.useAI ? '（调用模型）' : '（本地）'}`
  }
  return a.type
}

/** 上次触发的结果。只在 `lastFiredAt` 存在时渲染，所以 null 那档只会是「跑过但没记结果」 */
function automationResultLabel(t: AutomationView): string {
  // 插件任务宿主只知道「投递到了插件」，不知道执行结果 —— 文案按 runtime.ts:736 的
  // 设计契约写「已交给插件」而不是「成功」（不假装看得见）。e2e plugin-schedule ③ 钉这句。
  if (ownerPluginId(t.owner)) return t.lastOk ? '已交给插件' : `失败：${t.lastError ?? '未知错误'}`
  if (t.lastOk) return '成功'
  return `失败：${t.lastError ?? '未知错误'}`
}

async function runAutomationNow(id: string): Promise<void> {
  autoBusyId.value = id
  autoMsg.value = ''
  try {
    const res = await window.api.ai.automationRunNow(id)
    autoMsg.value = res.ok ? '已执行一次' : `执行失败：${res.error ?? '未知错误'}`
    if (res.digest) lastDigest.value = res.digest
    else await loadLastDigest()
    await loadAutomations()
  } finally {
    autoBusyId.value = null
  }
}

async function toggleAutomation(task: AutomationView): Promise<void> {
  autoBusyId.value = task.id
  try {
    autoTasks.value = await window.api.ai.automationSetEnabled(task.id, !task.enabled)
  } finally {
    autoBusyId.value = null
  }
}

/** 三份预置简报：一键追加并保存；已存在同 id 就只提示，不覆盖用户改过的配置 */
async function addDigestPreset(kind: 'morning' | 'evening' | 'weekly'): Promise<void> {
  autoMsg.value = ''
  const presets = {
    morning: {
      id: 'daily-brief-morning',
      label: '今日简报',
      cron: '0 9 * * *',
      action: {
        type: 'aiDigest',
        template: 'morning',
        sources: ['calendar', 'reminders', 'focus', 'notes'],
        output: 'notification'
      }
    },
    evening: {
      id: 'daily-brief-evening',
      label: '今日复盘',
      cron: '30 18 * * *',
      action: {
        type: 'aiDigest',
        template: 'evening',
        sources: ['calendar', 'reminders', 'focus', 'notes'],
        output: 'notification'
      }
    },
    weekly: {
      id: 'daily-brief-weekly',
      label: '本周回顾',
      cron: '0 18 * * 5',
      action: {
        type: 'aiDigest',
        template: 'weekly',
        sources: ['calendar', 'reminders', 'focus', 'notes'],
        output: 'note'
      }
    }
  } as const
  const p = presets[kind]
  if (autoTasks.value.some((t) => t.id === p.id)) {
    autoMsg.value = `已存在「${p.label}」，未覆盖`
    return
  }
  autoBusyId.value = p.id
  try {
    const existing = autoTasks.value.map((t) => ({
      id: t.id,
      label: t.label,
      cron: t.cron,
      enabled: t.enabled,
      action: t.action
    }))
    const res = await window.api.ai.automationSave([
      ...existing,
      { ...p, enabled: true, lastFiredAt: null, lastOk: null }
    ])
    autoTasks.value = res.tasks
    if (res.rejected.length > 0) {
      autoMsg.value = res.rejected.map((r) => `第 ${r.index + 1} 条 ${r.reason}`).join('；')
    } else {
      autoMsg.value = `已添加「${p.label}」，默认本地生成、不调用远程模型`
    }
    await loadAutomations()
  } finally {
    autoBusyId.value = null
  }
}

onMounted(() => {
  void loadAutomations()
  void loadLastDigest()
})
</script>

<template>
          <!-- 定时任务（P-4④）：cron 按本机本地时间判定，动作面只留无人值守说得通的几类 -->
          <section class="mb-8">
            <h2 class="mb-3 text-[12px] font-medium uppercase tracking-wider text-fg-tertiary">
              定时任务
            </h2>
            <div class="overflow-hidden rounded-xl bg-surface-1 ring-1 ring-line-subtle">
              <div class="border-b border-line-subtle px-4 py-2.5 text-[12px] text-fg-tertiary">
                标准 5 字段 cron（分 时 日 月 周，本机时间）。应用没在跑的时候不会补跑。
              </div>
              <div class="flex flex-wrap items-center gap-2 border-b border-line-subtle px-4 py-2.5">
                <span class="text-[12px] text-fg-tertiary">预置：</span>
                <UButton size="sm" variant="ghost" @click="addDigestPreset('morning')">
                  每日 9:00 今日简报
                </UButton>
                <UButton size="sm" variant="ghost" @click="addDigestPreset('evening')">
                  每日 18:30 复盘
                </UButton>
                <UButton size="sm" variant="ghost" @click="addDigestPreset('weekly')">
                  每周五 18:00 周报
                </UButton>
                <span class="text-[11px] text-fg-tertiary">默认本地生成，不调用远程模型</span>
              </div>
              <div
                v-if="lastDigest"
                class="border-b border-line-subtle px-4 py-2.5"
                data-testid="digest-last"
              >
                <div class="flex flex-wrap items-center gap-2">
                  <span class="text-[12px] text-fg-tertiary">最近简报：</span>
                  <span class="text-[12px] font-medium text-fg-primary">{{ lastDigest.title }}</span>
                  <span class="text-[11px] text-fg-tertiary">
                    {{ lastDigest.output === 'note' ? '已存笔记' : '已发通知' }}
                  </span>
                  <button
                    v-for="s in lastDigest.sources"
                    :key="s.source"
                    type="button"
                    class="rounded-full bg-surface-active px-2 py-0.5 text-[11px] text-fg-secondary hover:text-fg-primary"
                    :title="`打开${DIGEST_SOURCE_LABEL[s.source]}，核对简报来源`"
                    data-testid="digest-source"
                    @click="openDigestSource(s.source)"
                  >
                    {{ DIGEST_SOURCE_LABEL[s.source] }} {{ s.count }}
                  </button>
                </div>
              </div>
              <div
                v-for="t in autoTasks"
                :key="t.id"
                class="border-b border-line-subtle px-4 py-3"
                data-testid="automation-row"
              >
                <div class="flex items-center gap-2">
                  <span class="text-[14px] font-medium text-fg-primary">{{ t.label }}</span>
                  <span class="font-mono text-[11px] text-fg-tertiary">{{ t.cron }}</span>
                  <span
                    v-if="!t.cronValid"
                    class="rounded-full bg-fg-danger/10 px-2 py-0.5 text-[11px] text-fg-danger"
                  >
                    表达式不合法
                  </span>
                  <span class="min-w-0 flex-1 truncate font-mono text-[11px] text-fg-tertiary">
                    {{ automationActionLabel(t) }}
                  </span>
                  <!-- 后台会跑的东西必须看得见是谁安排的：插件登记的那条带上来源 -->
                  <span
                    v-if="automationOwner(t)"
                    class="shrink-0 rounded-full bg-surface-active px-2 py-0.5 text-[11px] text-fg-secondary"
                  >
                    {{ automationOwner(t) }}
                  </span>
                  <UButton
                    size="sm"
                    variant="ghost"
                    :loading="autoBusyId === t.id"
                    @click="runAutomationNow(t.id)"
                  >
                    立刻跑一次
                  </UButton>
                  <USwitch
                    :model-value="t.enabled"
                    label="自动化开关"
                    @update:model-value="toggleAutomation(t)"
                  />
                </div>
                <div v-if="t.lastFiredAt" class="mt-1 text-[11px] text-fg-tertiary">
                  上次 {{ new Date(t.lastFiredAt).toLocaleString('zh-CN', { hour12: false }) }} ·
                  <span :class="t.lastOk ? 'text-fg-success' : 'text-fg-danger'">
                    {{ automationResultLabel(t) }}
                  </span>
                </div>
              </div>
              <div
                v-if="autoTasks.length === 0"
                class="px-4 py-6 text-center text-[12px] text-fg-tertiary"
              >
                还没有定时任务
              </div>
              <div class="px-4 py-3">
                <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary">
                  任务列表（JSON 数组）
                </label>
                <UTextarea
                  v-model="autoJson"
                  :rows="8"
                  mono
                  resize="y"
                  spellcheck="false"
                  data-testid="automation-json"
                  placeholder='[{ "id": "morning", "label": "早上问一句", "cron": "30 9 * * *", "action": { "type": "ai", "prompt": "今天有什么安排" } }]'
                />
                <div class="mt-2 flex items-center gap-3">
                  <UButton size="sm" variant="primary" @click="saveAutomations">保存并生效</UButton>
                  <UButton size="sm" variant="ghost" @click="loadAutomations">重新读取</UButton>
                  <span
                    v-if="autoMsg"
                    class="text-[12px] text-fg-tertiary"
                    data-testid="automation-msg"
                  >
                    {{ autoMsg }}
                  </span>
                </div>
              </div>
            </div>
          </section>
</template>
