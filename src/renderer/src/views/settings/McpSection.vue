<script setup lang="ts">
/**
 * 设置 · MCP 服务器分区（C3 后续，2026-12-02 自 SettingsView.vue 抽出）
 *
 * 自管读取/保存/连接/调用：配置编辑器永远只显示公开形态（不含 env 值），
 * env 由主进程按 id 沿用本机原值。
 */
import { onMounted, ref } from 'vue'
import UButton from '@components/ui/UButton.vue'
import UTextarea from '@components/ui/UTextarea.vue'

type McpOverviewT = Awaited<ReturnType<typeof window.api.ai.mcpOverview>>
const mcp = ref<McpOverviewT | null>(null)
/** 编辑器里是「公开形态」，所以永远不含 env 值——保存时主进程按 id 沿用本机原值 */
const mcpJson = ref('[]')
const mcpBusyId = ref<string | null>(null)
const mcpMsg = ref('')
const mcpCallResult = ref<Record<string, string>>({})

async function loadMcp(): Promise<void> {
  try {
    const view = await window.api.ai.mcpOverview()
    mcp.value = view
    mcpJson.value = JSON.stringify(
      view.servers.map((x) => ({
        id: x.id,
        label: x.label,
        ...(x.transport === 'http' ? { transport: 'http', url: x.url ?? '' } : { command: x.command, args: x.args }),
        enabled: x.enabled,
        ...(x.toolPolicy ? { toolPolicy: x.toolPolicy } : {})
      })),
      null,
      2
    )
  } catch {
    mcpMsg.value = '读取 MCP 配置失败'
  }
}

async function saveMcpJson(): Promise<void> {
  mcpMsg.value = ''
  let parsed: unknown
  try {
    parsed = JSON.parse(mcpJson.value)
  } catch (error) {
    mcpMsg.value = `JSON 不合法：${(error as Error).message}`
    return
  }
  const res = await window.api.ai.mcpSetServers(parsed)
  if (res.rejected.length > 0) {
    mcpMsg.value =
      `已保存 ${res.servers.length} 个，拒绝 ${res.rejected.length} 个：` +
      res.rejected.map((r) => `第 ${r.index + 1} 条 ${r.reason}`).join('；')
  } else {
    mcpMsg.value = `已保存 ${res.servers.length} 个`
  }
  await loadMcp()
}

async function mcpConnect(id: string): Promise<void> {
  mcpBusyId.value = id
  mcpMsg.value = ''
  try {
    const view = await window.api.ai.mcpConnect(id)
    mcpMsg.value =
      view.status === 'ready'
        ? `${view.serverName ?? id} 已连接，${view.tools.length} 个工具${
            view.skipped > 0 ? `（${view.skipped} 个非法条目已忽略）` : ''
          }`
        : `连不上：${view.error ?? view.status}`
    await loadMcp()
  } finally {
    mcpBusyId.value = null
  }
}

async function mcpStop(id: string): Promise<void> {
  mcpBusyId.value = id
  try {
    await window.api.ai.mcpStop(id)
    await loadMcp()
  } finally {
    mcpBusyId.value = null
  }
}

async function mcpCall(id: string, tool: string): Promise<void> {
  mcpBusyId.value = `${id}:${tool}`
  try {
    const res = await window.api.ai.mcpCallTool(id, tool, {})
    mcpCallResult.value = {
      ...mcpCallResult.value,
      [`${id}:${tool}`]: res.ok
        ? res.text +
          (res.ignoredContent > 0 ? `\n（忽略了 ${res.ignoredContent} 段非文本内容）` : '')
        : `失败：${res.error ?? '未知错误'}`
    }
  } finally {
    mcpBusyId.value = null
  }
}

onMounted(() => {
  void loadMcp()
})
</script>

<template>
          <section class="mb-8">
            <h2 class="mb-3 text-[12px] font-medium uppercase tracking-wider text-fg-tertiary">
              MCP 服务器
            </h2>
            <div class="overflow-hidden rounded-xl bg-surface-1 ring-1 ring-line-subtle">
              <div class="border-b border-line-subtle px-4 py-3">
                <div class="text-[13px] text-fg-tertiary">
                  这些命令会在本机直接执行（不经过 shell），只连接你在下面写下的服务器。
                </div>
              </div>

              <div
                v-for="srv in mcp?.servers ?? []"
                :key="srv.id"
                class="border-b border-line-subtle px-4 py-3"
                data-testid="mcp-server-row"
              >
                <div class="flex items-center gap-2">
                  <span class="text-[14px] font-medium text-fg-primary">{{ srv.label }}</span>
                  <span
                    class="rounded-full px-2 py-0.5 text-[11px]"
                    :class="
                      srv.status === 'ready'
                        ? 'bg-fg-success/15 text-fg-success'
                        : srv.status === 'error'
                          ? 'bg-fg-danger/10 text-fg-danger'
                          : 'bg-surface-2 text-fg-tertiary'
                    "
                  >
                    {{
                      srv.status === 'ready'
                        ? `已连接 · ${srv.tools.length} 个工具`
                        : srv.status === 'error'
                          ? '连接失败'
                          : srv.status === 'connecting'
                            ? '连接中'
                            : '未连接'
                    }}
                  </span>
                  <span v-if="!srv.enabled" class="text-[11px] text-fg-tertiary">（已停用）</span>
                  <span class="min-w-0 flex-1 truncate font-mono text-[11px] text-fg-tertiary">
                    {{ srv.transport === 'http' ? srv.url : [srv.command, ...srv.args].join(' ') }}
                  </span>
                  <UButton
                    v-if="srv.status === 'ready'"
                    size="sm"
                    variant="ghost"
                    :loading="mcpBusyId === srv.id"
                    @click="mcpStop(srv.id)"
                  >
                    停止
                  </UButton>
                  <UButton
                    v-else
                    size="sm"
                    variant="ghost"
                    :loading="mcpBusyId === srv.id"
                    @click="mcpConnect(srv.id)"
                  >
                    连接
                  </UButton>
                </div>
                <div v-if="srv.error" class="mt-1 text-[12px] text-fg-danger">
                  {{ srv.error }}
                </div>
                <div v-if="srv.errors && srv.errors.length > 1" class="mt-1 space-y-0.5">
                  <div
                    v-for="(err, i) in srv.errors.slice(1)"
                    :key="i"
                    class="font-mono text-[11px] text-fg-tertiary"
                  >
                    · {{ err }}
                  </div>
                </div>
                <div v-if="srv.skipped > 0" class="mt-1 text-[12px] text-fg-tertiary">
                  {{ srv.skipped }} 个非法工具条目已忽略
                </div>
                <div v-if="srv.envKeys.length > 0" class="mt-1 text-[11px] text-fg-tertiary">
                  env：{{ srv.envKeys.join(', ') }}（值不回显，保存时按 id 沿用本机原值）
                </div>
                <div v-if="srv.headerKeys.length > 0" class="mt-1 text-[11px] text-fg-tertiary">
                  headers：{{ srv.headerKeys.join(', ') }}（值不回显，保存时按 id 沿用本机原值）
                </div>
                <div v-if="srv.toolPolicy" class="mt-1 text-[11px] text-fg-tertiary">
                  工具策略：默认 {{ srv.toolPolicy.default ?? '按标注' }}，
                  {{ Object.keys(srv.toolPolicy.tools ?? {}).length }} 个单独设置
                </div>
                <div v-if="srv.tools.length > 0" class="mt-2 space-y-1.5">
                  <div
                    v-for="t in srv.tools"
                    :key="t.name"
                    class="flex items-center gap-2 rounded-lg bg-surface-2 px-2.5 py-1.5"
                  >
                    <span class="min-w-0 flex-1 truncate font-mono text-[12px] text-fg-primary">
                      {{ t.name }}
                    </span>
                    <span class="shrink-0 text-[11px] text-fg-tertiary">
                      {{
                        t.required.length > 0 ? `需参数：${t.required.join(', ')}` : '无必填参数'
                      }}
                    </span>
                    <UButton
                      v-if="t.required.length === 0"
                      size="sm"
                      variant="ghost"
                      :loading="mcpBusyId === `${srv.id}:${t.name}`"
                      @click="mcpCall(srv.id, t.name)"
                    >
                      调用
                    </UButton>
                  </div>
                  <!-- v-for 包 template：v-show 与 v-for 同节点时 key 的位置在 Vue 3 里不合法 -->
                  <template v-for="(result, key) in mcpCallResult" :key="key">
                    <div
                      v-if="key.startsWith(`${srv.id}:`)"
                      class="whitespace-pre-wrap rounded-lg bg-surface-inverse px-2.5 py-2 font-mono text-[11px] text-white/90"
                      data-testid="mcp-call-result"
                    >
                      {{ result }}
                    </div>
                  </template>
                </div>
              </div>
              <div
                v-if="!mcp || mcp.servers.length === 0"
                class="px-4 py-6 text-center text-[12px] text-fg-tertiary"
              >
                还没有配置 MCP 服务器
              </div>

              <div class="px-4 py-3">
                <label class="mb-1.5 block text-[12px] font-medium text-fg-tertiary">
                  配置（JSON 数组）
                </label>
                <UTextarea
                  v-model="mcpJson"
                  :rows="7"
                  mono
                  resize="y"
                  data-testid="mcp-json"
                  spellcheck="false"
                  placeholder='[{ "id": "demo", "command": "node", "args": ["server.mjs"] }]'
                />
                <div class="mt-2 flex items-center gap-3">
                  <UButton size="sm" variant="primary" @click="saveMcpJson">保存并生效</UButton>
                  <UButton size="sm" variant="ghost" @click="loadMcp">重新读取</UButton>
                  <span v-if="mcpMsg" class="text-[12px] text-fg-tertiary" data-testid="mcp-msg">
                    {{ mcpMsg }}
                  </span>
                </div>
              </div>
            </div>
          </section>
</template>
