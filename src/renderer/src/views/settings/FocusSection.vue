<script setup lang="ts">
/**
 * 设置 · 专注护盾分区（C3 后续，2026-12-02 自 SettingsView.vue 抽出）
 *
 * 自管读取/保存：开关、拦截档位、应用与网站清单都在这一节内闭环。
 */
import { onMounted, ref } from 'vue'
import AppIcon from '@components/AppIcon.vue'
import USwitch from '@components/ui/USwitch.vue'
import UTextarea from '@components/ui/UTextarea.vue'

const shieldEnabled = ref(false)
const shieldSupported = ref(true)
const shieldWebsiteSupported = ref(true)
const shieldAppsDraft = ref('')
const shieldWebsitesDraft = ref('')
const shieldMode = ref<'remind' | 'hide' | 'quit'>('remind')

async function loadShieldConfig(): Promise<void> {
  try {
    const cfg = await window.api.focusShield.getConfig()
    shieldEnabled.value = cfg.enabled
    shieldSupported.value = cfg.supported
    shieldWebsiteSupported.value = cfg.websiteBlockSupported ?? true
    shieldAppsDraft.value = cfg.apps.join(', ')
    shieldWebsitesDraft.value = (cfg.websites ?? []).join(', ')
    shieldMode.value = cfg.mode ?? 'remind'
  } catch {
    shieldSupported.value = false
  }
}

async function setShieldMode(mode: 'remind' | 'hide' | 'quit'): Promise<void> {
  const cfg = await window.api.focusShield.setConfig({ mode })
  shieldMode.value = cfg.mode ?? mode
}

async function toggleShieldEnabled(): Promise<void> {
  const next = !shieldEnabled.value
  try {
    const cfg = await window.api.focusShield.setConfig({ enabled: next })
    shieldEnabled.value = cfg.enabled
  } catch {
    /* 设置失败保持原状态 */
  }
}

async function saveShieldApps(): Promise<void> {
  const apps = shieldAppsDraft.value
    .split(/[,，\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
  shieldAppsDraft.value = apps.join(', ')
  try {
    const cfg = await window.api.focusShield.setConfig({ apps })
    shieldAppsDraft.value = cfg.apps.join(', ')
  } catch (e) {
    console.debug('[settings] 护盾应用保存失败:', e)
  }
}

async function saveShieldWebsites(): Promise<void> {
  const websites = shieldWebsitesDraft.value
    .split(/[,，\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
  shieldWebsitesDraft.value = websites.join(', ')
  try {
    const cfg = await window.api.focusShield.setConfig({ websites })
    shieldWebsitesDraft.value = (cfg.websites ?? []).join(', ')
  } catch (e) {
    console.debug('[settings] 护盾网站保存失败:', e)
  }
}

onMounted(() => {
  void loadShieldConfig()
})
</script>

<template>
          <h1 class="mb-1 text-[28px] font-semibold tracking-tight text-fg-primary">专注</h1>
          <p class="mb-8 text-[14px] text-fg-tertiary">番茄钟专注时屏蔽干扰应用和网站。</p>

          <section class="mb-8">
            <div class="overflow-hidden rounded-xl bg-surface-1 ring-1 ring-line-subtle">
              <!-- 启用开关 -->
              <div class="flex items-center gap-3 border-b border-line-subtle px-4 py-3">
                <div
                  class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--color-warning)]/10 text-[var(--color-warning)]"
                >
                  <AppIcon icon="ri-shield-line" :size="16" />
                </div>
                <div class="min-w-0 flex-1">
                  <div class="text-[14px] font-medium text-fg-primary">专注护盾</div>
                  <div class="mt-0.5 text-[12px] text-fg-tertiary">
                    工作计时进行中，清单内应用/网站切到前台即弹出全屏提醒
                  </div>
                </div>
                <USwitch
                  :model-value="shieldEnabled"
                  :disabled="!shieldSupported"
                  label="专注护盾"
                  @update:model-value="toggleShieldEnabled"
                />
              </div>

              <!-- 拦截档位（2026-09-28 真拦截升级：应用命中才执行 hide/quit；网站命中恒为遮罩） -->
              <div class="border-b border-line-subtle px-4 py-4">
                <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary"
                  >拦截方式（应用命中时；网站命中始终为遮罩提醒）</label
                >
                <div class="flex gap-2">
                  <button
                    v-for="opt in [
                      { value: 'remind', label: '遮罩提醒', hint: '仅弹出全屏提醒' },
                      { value: 'hide', label: '隐藏应用', hint: '会话结束自动恢复' },
                      { value: 'quit', label: '退出应用', hint: '优雅退出，保存提示照常' }
                    ]"
                    :key="opt.value"
                    type="button"
                    :disabled="!shieldSupported || !shieldEnabled"
                    class="flex-1 rounded-lg px-3 py-2 text-left ring-1 transition-all disabled:opacity-40"
                    :class="
                      shieldMode === opt.value
                        ? 'bg-brand-500/10 ring-brand-500/50'
                        : 'ring-line-subtle hover:bg-surface-hover'
                    "
                    @click="setShieldMode(opt.value as 'remind' | 'hide' | 'quit')"
                  >
                    <div class="text-[13px] font-medium text-fg-primary">{{ opt.label }}</div>
                    <div class="mt-0.5 text-[11px] text-fg-tertiary">{{ opt.hint }}</div>
                  </button>
                </div>
              </div>

              <!-- 屏蔽清单 -->
              <div class="space-y-4 px-4 py-4">
                <div>
                  <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary"
                    >屏蔽清单（应用名片段，逗号分隔）</label
                  >
                  <UTextarea
                    v-model="shieldAppsDraft"
                    :rows="2"
                    mono
                    :disabled="!shieldSupported"
                    placeholder="游戏, chrome, bilibili"
                    @blur="saveShieldApps"
                  />
                </div>
                <div>
                  <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary">
                    网站屏蔽（域名片段，逗号分隔）
                    <span v-if="!shieldWebsiteSupported" class="text-[var(--color-warning)]"
                      >（仅 macOS 支持）</span
                    >
                  </label>
                  <UTextarea
                    v-model="shieldWebsitesDraft"
                    :rows="2"
                    mono
                    :disabled="!shieldSupported || !shieldWebsiteSupported"
                    placeholder="youtube.com, twitter.com, bilibili.com"
                    @blur="saveShieldWebsites"
                  />
                </div>
              </div>
            </div>
          </section>
</template>
