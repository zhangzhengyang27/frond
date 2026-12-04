<template>
  <section class="mb-8">
    <h2 class="mb-3 text-[12px] font-medium uppercase tracking-wider text-fg-tertiary">
      系统级上下文捕获
    </h2>
    <div class="overflow-hidden rounded-xl bg-surface-1 ring-1 ring-line-subtle">
      <div class="flex items-center gap-3 px-4 py-3">
        <div class="min-w-0 flex-1">
          <div class="text-[14px] font-medium text-fg-primary">选中即触发</div>
          <div class="mt-0.5 text-[12px] text-fg-tertiary">
            Quick AI 热键会先看前台应用：Explorer / Finder 选中项、浏览器标签、选中文本、剪贴板
            URL，按这个顺序取第一个可用上下文
          </div>
        </div>
        <USwitch :model-value="enabled" @update:model-value="setEnabled" />
      </div>
      <div class="border-t border-line-subtle px-4 py-3">
        <div class="flex items-start gap-3">
          <div class="min-w-0 flex-1">
            <div class="text-[14px] font-medium text-fg-primary">敏感应用黑名单</div>
            <div class="mt-0.5 text-[12px] text-fg-tertiary">
              每行一个应用名片段，大小写不敏感。命中时连内容都不读，只写一条日志。留空表示不屏蔽
            </div>
          </div>
          <button
            type="button"
            class="shrink-0 rounded-md px-2 py-1 text-[11px] text-fg-tertiary ring-1 ring-line-subtle hover:text-fg-primary"
            @click="restoreDefaults"
          >
            恢复默认
          </button>
        </div>
        <textarea
          v-model="blacklistText"
          rows="6"
          spellcheck="false"
          class="mt-3 w-full resize-y rounded-lg bg-surface-2 px-3 py-2 font-mono text-[12px] leading-5 text-fg-primary outline-none ring-1 ring-line-subtle focus:ring-line-strong"
          placeholder="1password&#10;bank&#10;terminal"
        />
        <div class="mt-2 flex items-center gap-3">
          <button
            type="button"
            class="rounded-md bg-accent px-3 py-1.5 text-[12px] font-medium text-white disabled:opacity-50"
            :disabled="saving"
            @click="saveBlacklist"
          >
            {{ saving ? '保存中…' : '保存黑名单' }}
          </button>
          <span v-if="notice" class="text-[11px] text-fg-tertiary">{{ notice }}</span>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import USwitch from '@components/ui/USwitch.vue'
import { DEFAULT_SENSITIVE_APPS } from '@shared/contextCapture'

const enabled = ref(true)
const blacklistText = ref('')
const saving = ref(false)
const notice = ref('')

async function load(): Promise<void> {
  const config = await window.api.launcher.contextCaptureGetConfig()
  enabled.value = config.enabled
  blacklistText.value = config.appBlacklist.join('\n')
}

async function save(patch: { enabled?: boolean; appBlacklist?: string[] }): Promise<void> {
  saving.value = true
  notice.value = ''
  try {
    const result = await window.api.launcher.contextCaptureSetConfig(patch)
    enabled.value = result.config.enabled
    blacklistText.value = result.config.appBlacklist.join('\n')
    notice.value = '已保存'
  } catch (error) {
    notice.value = `保存失败：${error instanceof Error ? error.message : String(error)}`
  } finally {
    saving.value = false
  }
}

function setEnabled(value: boolean): void {
  void save({ enabled: value })
}

function saveBlacklist(): void {
  const appBlacklist = blacklistText.value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  void save({ appBlacklist })
}

function restoreDefaults(): void {
  blacklistText.value = DEFAULT_SENSITIVE_APPS.join('\n')
  void save({ appBlacklist: [...DEFAULT_SENSITIVE_APPS] })
}

onMounted(() => {
  void load()
})
</script>
