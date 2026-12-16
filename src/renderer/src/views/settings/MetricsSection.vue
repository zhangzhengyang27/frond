<script setup lang="ts">
/**
 * 设置 · 本地使用统计（WP8-01）
 *
 * 数据只在本机 SQLite；这里没有任何上传开关，导出/清空都由用户手动点。
 */
import { onMounted, ref } from 'vue'
import UButton from '@components/ui/UButton.vue'
import { METRIC_EVENT_LABELS, type MetricEvent } from '@shared/metrics'

type MetricRowT = Awaited<ReturnType<typeof window.api.metrics.list>>[number]
const stats = ref<Array<{ event: MetricEvent; count: number }>>([])
const rows = ref<MetricRowT[]>([])
const msg = ref('')
const busy = ref(false)

async function load(): Promise<void> {
  try {
    const [s, l] = await Promise.all([window.api.metrics.stats(), window.api.metrics.list(50)])
    stats.value = s
    rows.value = l
  } catch {
    msg.value = '读取本地统计失败'
  }
}

async function exportJson(): Promise<void> {
  busy.value = true
  try {
    const text = await window.api.metrics.exportJson()
    const blob = new Blob([text], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `frond-metrics-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
    msg.value = '已导出 JSON（不含正文/路径/密钥）'
  } finally {
    busy.value = false
  }
}

async function clearAll(): Promise<void> {
  if (!window.confirm('清空本机全部使用统计？此操作不可撤销。')) return
  busy.value = true
  try {
    const n = await window.api.metrics.clear()
    msg.value = `已清空 ${n} 条`
    await load()
  } finally {
    busy.value = false
  }
}

function label(event: string): string {
  return METRIC_EVENT_LABELS[event as MetricEvent] ?? event
}

onMounted(() => {
  void load()
})
</script>

<template>
  <section class="mb-8">
    <h2 class="mb-3 text-[12px] font-medium uppercase tracking-wider text-fg-tertiary">
      本地使用统计
    </h2>
    <div class="overflow-hidden rounded-xl bg-surface-1 ring-1 ring-line-subtle">
      <div class="border-b border-line-subtle px-4 py-3 text-[12px] text-fg-tertiary">
        只存在本机 SQLite，不自动上传；不记录正文、文件路径、URL 或密钥。默认保留 180 天。
      </div>
      <div v-if="stats.length === 0" class="px-4 py-6 text-center text-[12px] text-fg-tertiary">
        还没有统计数据
      </div>
      <div
        v-for="s in stats"
        :key="s.event"
        class="flex items-center gap-3 border-b border-line-subtle px-4 py-2.5"
      >
        <span class="text-[13px] text-fg-primary">{{ label(s.event) }}</span>
        <span class="font-mono text-[11px] text-fg-tertiary">{{ s.event }}</span>
        <span class="min-w-0 flex-1" />
        <span class="font-mono text-[12px] text-fg-secondary">{{ s.count }}</span>
      </div>
      <details v-if="rows.length > 0" class="border-b border-line-subtle px-4 py-2.5">
        <summary class="cursor-pointer text-[12px] text-fg-tertiary">
          最近 {{ rows.length }} 条
        </summary>
        <div class="mt-2 max-h-56 space-y-1 overflow-auto">
          <div v-for="r in rows" :key="r.id" class="font-mono text-[11px] text-fg-tertiary">
            {{ new Date(r.createdAt).toLocaleString('zh-CN', { hour12: false }) }} · {{ r.event }} ·
            {{ JSON.stringify(r.props) }}
          </div>
        </div>
      </details>
      <div class="flex items-center gap-2 px-4 py-3">
        <UButton size="sm" variant="ghost" :loading="busy" @click="exportJson">导出 JSON</UButton>
        <UButton size="sm" variant="ghost" :loading="busy" @click="clearAll">清空</UButton>
        <span class="text-[11px] text-fg-tertiary">{{ msg }}</span>
      </div>
    </div>
  </section>
</template>
