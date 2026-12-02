<script setup lang="ts">
/**
 * 设置 · 崩溃上报分区（C3 后续，2026-12-02 自 SettingsView.vue 抽出）
 *
 * opt-in：只在本机记录转储，不自动上传；发不发由用户在下次启动的提醒里决定。
 */
import { onMounted, ref } from 'vue'
import AppIcon from '@components/AppIcon.vue'
import UButton from '@components/ui/UButton.vue'
import USwitch from '@components/ui/USwitch.vue'

// ── 崩溃上报（opt-in：仅本地收集转储，无服务器自动上传）──
const crashOptIn = ref(false)
const crashPending = ref(0)
const crashMsg = ref('')
async function loadCrashStatus(): Promise<void> {
  try {
    const s = await window.api.crash.getStatus()
    crashOptIn.value = s.optIn
    crashPending.value = s.pendingCount
  } catch {
    /* 状态读不到就按默认关显示 */
  }
}
async function chooseCrashOptIn(on: boolean): Promise<void> {
  try {
    const s = await window.api.crash.setOptIn(on)
    crashOptIn.value = s.optIn
    crashPending.value = s.pendingCount
    crashMsg.value = on ? '已开启：只在本机记录崩溃转储，不会自动上传' : '已关闭'
  } catch {
    crashMsg.value = '保存失败'
  }
}
async function onOpenCrashIssue(): Promise<void> {
  const res = await window.api.crash.openIssueTemplate()
  crashMsg.value = res.ok ? '诊断信息已复制，粘贴到 Issue 正文即可' : `打开失败：${res.error ?? ''}`
}

onMounted(() => {
  void loadCrashStatus()
})
</script>

<template>
          <!-- 崩溃上报（opt-in）：转储只留本机，发不发由用户在下次启动的提醒里决定 -->
          <section class="mb-8">
            <h2 class="mb-3 text-[12px] font-medium uppercase tracking-wider text-fg-tertiary">
              崩溃上报
            </h2>
            <div class="overflow-hidden rounded-xl bg-surface-1 ring-1 ring-line-subtle">
              <div class="flex items-center gap-3 px-4 py-3">
                <div
                  class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-fg-tertiary"
                >
                  <AppIcon icon="ri-bug-line" :size="16" />
                </div>
                <div class="min-w-0 flex-1">
                  <div class="text-[14px] font-medium text-fg-primary">收集崩溃转储</div>
                  <div class="text-[12px] text-fg-tertiary">
                    仅在本机记录异常退出的转储文件，不会自动上传；下次启动发现新记录时会提醒你
                  </div>
                </div>
                <USwitch
                  :model-value="crashOptIn"
                  label="崩溃收集开关"
                  @update:model-value="chooseCrashOptIn"
                />
              </div>
              <div
                v-if="crashPending > 0"
                class="flex items-center gap-3 border-t border-line-subtle px-4 py-3"
                data-testid="crash-pending"
              >
                <div class="min-w-0 flex-1 text-[12px] text-fg-tertiary">
                  检测到 {{ crashPending }} 份未处理的崩溃记录
                </div>
                <UButton size="sm" variant="secondary" @click="onOpenCrashIssue">
                  打开 Issue 页面
                </UButton>
              </div>
              <div
                v-if="crashMsg"
                class="border-t border-line-subtle px-4 py-2 text-[12px] text-fg-tertiary"
                data-testid="crash-msg"
              >
                {{ crashMsg }}
              </div>
            </div>
          </section>
</template>
