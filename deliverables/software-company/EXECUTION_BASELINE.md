# Frond 执行基线（WP0-01）

> 执行日期：2026-12-04
> 执行环境：Windows 10 Pro 22H2（19045）· Node v22.23.2 · pnpm 9.12.3 · Electron 38.8.6
> 仓库：`F:/publish/frond` · 分支 `main` · HEAD `3571404` · tag `v0.3.0`
> 性质：WP0-01 基线冻结，不改产品代码。所有读数均为本机实测，不引用旧文档数字。

---

## 1. 命令与读数

| 命令 | 结果 |
|---|---|
| `git status --short` | 仅 `?? deliverables/`，工作区无代码改动 |
| `git log -8 --oneline --decorate` | HEAD `3571404 feat(ai): 完善快捷动作与 DeepSeek 参数配置`；`origin/main` 在其前一个提交 `53caf4b` |
| `git tag --sort=-creatordate` | `v0.3.0`、`v0.2.1`、`v0.2.0`、`v0.1.0` |
| `git rev-list v0.3.0..HEAD --count` | 36 |
| `git diff --name-only v0.3.0..HEAD` | 217 个文件 |
| `git rev-list --left-right --count origin/main...HEAD` | `0 1`（本地领先 1 个提交，未推送） |
| `node scripts/recovery/snapshot-readings.mjs` | src 源文件 478；单测文件 204；迁移 35；重建件 23；e2e spec 41；**IPC 契约通道 0（脚本已知缺陷）**；裸 `ipcMain.handle` 4 |
| IPC 契约通道（人工统计 `src/shared/ipc/*.ts`） | **383**：ai 84 / core 47 / data 65 / launcher 86 / pomodoro 53 / system 48 |
| `pnpm typecheck` | **通过**（tsc node + vue-tsc web，exit 0） |
| `pnpm exec vitest run` | **229 个测试文件；1564 passed / 6 skipped / 2 todo（1572）**；20.18s |
| `pnpm build` | **通过**（先 typecheck，再 electron-vite build；renderer `✓ built in 5.24s`） |
| `pnpm test:e2e` | 本轮未跑：WP0 不改代码，且全量 e2e 需 GUI + 先 build；留到改动 UI/IPC 的 WP |
| `pnpm lint` | 本轮未跑：无代码改动，避免把存量告警混进基线 |

### 1.1 与计划文档基线的一致性

- 测试用例数 **一致**：计划写 1564 passed / 6 skipped / 2 todo，实测完全相同。
- 单测文件数 **口径不同**：计划写 204，是 `snapshot-readings.mjs` 按 `src + packages + scripts` 的 `.test.ts` 计数；Vitest 实际收集 **229** 个文件（多出 `example-plugin/**/*.test.js` 等）。后续引用以“Vitest 229 文件 / 1564 用例”为准。
- 提交/文件数 **一致**：36 commits / 217 files。
- 迁移数 **一致**：35，最后一支 `035_launcher_link_previews.ts`，新迁移从 `036` 开始成立。

---

## 2. 代码事实抽查

| 能力 | 实测 | 证据 |
|---|---|---|
| Provider | `AI_PROVIDERS` 只有 `deepseek` 一项 | `src/shared/ai.ts`（目录数组） |
| 旧 Provider 处理 | 设置页把非 `deepseek` 的 provider 强制迁回 DeepSeek 默认端点；`deepseek-chat` 迁到新默认模型 | `src/renderer/src/views/settings/AISection.vue:101-109,145` |
| 兼容端点 | 底层仍按 OpenAI 兼容处理，`baseUrl` 可手填；本机/局域网端点免 Key | `src/shared/ai.ts` `isLocalAiBaseUrl` / `aiConfigUsable` |
| 上下文类型 | 6 类：text / file / image / url / clipboard / note | `src/shared/aiActions.ts:10` |
| 内置动作 | 10 个：explain、translate、summarize、rewrite、polish、shorten、extract-todos、explain-code、title、file-analyze | `src/shared/aiActions.ts:132-230` |
| 文件上下文 | 只带路径/文件名，不读正文 | `src/shared/aiActions.ts` `contextText` / `filePathsOf` |
| URL 上下文 | 只带标题 + URL；prompt 明确写“未抓取正文，不要编造” | `src/shared/aiActions.ts:392-397` |
| 图片上下文 | 只带 `path` + `ocrText`，不发原图 | `src/shared/aiActions.ts:21-30` |
| 结果写回 | 复制 / 存笔记 / 建提醒 / 继续问；`插入` 按钮存在但只在父级传 `allowInsert` 时显示（当前仅笔记页） | `AIActionPanel.vue:81-102,158-167` |
| 结果渲染 | Markdown + 代码块；支持停止生成（保留已生成部分） | `AIMarkdown.vue`、`AIActionPanel.vue:61,341-356` |
| 请求预览 | 已显示模型、本地/远程、`约 N 字`、截断告警 | `AIActionPanel.vue:20-27,212-221` |
| 预览字数口径 | `chars` = **正文 body 长度**，不含动作指令、范围标题、URL 提示；完整 prompt 更长 | `src/shared/aiActions.ts:379,387` |
| Prompt 构造路径 | **两条**：面板在渲染端 build 后走 `ai:chat`；主进程 `runAIAction` 自己 build（且不传 customActions） | `AIActionPanel.vue:295-320`；`AIService.ts:438` |
| Agent | 无 `tools` / `tool_calls` / 状态机；请求体只有 model/messages/temperature/max_tokens/stream/thinking | `AIService.ts:204-218` |
| MCP | 仅 stdio；配置无 `transport`/`url`/`headers`；无 annotations、无 per-tool policy | `src/shared/wire/mcp.ts`；`mcp/client.ts:2,95` |
| MCP 安全 | 配置变更仍有差分确认 | `mcp/store.ts:275` |
| 插件 AI | 权限只有 `clipboard.read/write`、`fs.open`、`net`、`schedule`；无 `ai.run`、无 `contextActions` | `src/shared/plugin-protocol.ts` 权限段 |
| 自动化 | 6 种动作：`ai` / `plugin` / `copyText` / `openUrl` / `app` / `system`；无 `aiDigest`；仅 cron | `src/shared/automation.ts:16-28` |
| 划词捕获 | macOS osascript + Windows PowerShell SendKeys 兜底；全格式剪贴板快照/还原 | `src/main/utils/selectionCapture.ts` |
| 默认热键 | 主窗 `Alt+Space`；划词 AI `CommandOrControl+Shift+Space` | `src/main/launcher/hotkeys.ts:27,35` |
| 插件数 | 21 个内置插件 | `plugins/` 目录 |
| 发布流水线 | 仅 `macos-latest`；Windows/Linux matrix 被注释暂停 | `.github/workflows/release.yml:24-31` |
| 自动更新源 | `electron-builder.yml` 与 `dev-app-update.yml` 已指向 `zhangzhengyang27/frond` | 两文件 publish 段 |
| 裸 IPC | 4 处，全在 `screenshot.ts`（存量，非新增） | `src/main/modules/screenshot.ts:110-121` |

---

## 3. 文档 / 仓库事实偏差清单

按“会不会误导下一轮实现”排序。P0 = 会直接导致按错误基线开发；P1 = 对外承诺与事实不符；P2 = 过期描述。

| # | 级别 | 位置 | 现在写的 | 实际 | 修复动作 |
|---|---|---|---|---|---|
| D1 | P0 | `README.md:21` | AI 为“BYOM 流式聊天（DeepSeek / 通义 / Ollama 预设）” | 预设只有 DeepSeek 一项；其余 provider 会被强制迁回 | 按 DG-1 结果改写；选 B 则删“预设”表述 |
| D2 | P0 | `docs/POSITIONING.md:36` | “BYOM 多 provider（Ollama/OpenRouter/自定义兼容端点）” | 同上，且与 Decision-011 的立项承诺冲突 | 按 DG-1 结果改写，并补一句当前边界 |
| D3 | P0 | `docs/AI_FEATURES_PRD_2026-12.md:33-34` | 划词只有 macOS / 4 个固定动作 / 不能存笔记建提醒；AI 页无 Markdown、无停止、无重新生成 | Windows SendKeys 兜底；10 个动作；6 类上下文；已有复制/存笔记/建提醒/继续问/插入；Markdown + 停止 | 文首加“已实现/未实现”状态块，改写基线表 |
| D4 | P0 | `docs/AI_FEATURES_PRD_2026-12.md:4,33` | 以 `aiAsk.ts`、`SelectionActionPanel.vue` 为现状 | `aiAsk.ts` 已不存在；`SelectionActionPanel.vue` 存在但全仓零引用（孤儿文件）；现役是 `AIActionPanel.vue` | 改为现役文件；标注孤儿文件待删 |
| D5 | P1 | `docs/COMPETITIVE_LANDSCAPE_2026-12.md:148` | “只有选中文本 → 解释/翻译/总结/改写；文件/图片/URL 没有统一动作面板” | 应用内 `AIActionPanel` 已覆盖 6 类上下文、10 个动作 | 加“应用内已部分实现，缺口在系统级捕获/真实内容/插件动作”注记 |
| D6 | P0 | `README.md:34` | Windows“系统级深度功能未做真机验证” | `docs/E2E_WINDOWS.md` 记录 2026-12-03 Windows 10 22H2 全量 126 tests = 118 passed / 0 failed / 8 skipped | 改为“已有全量 e2e 记录，未官方分发” |
| D7 | P1 | `package.json:9` | homepage `https://github.com/frond-app/frond-desktop` | 实测 HTTP **404**；真实仓库 `zhangzhengyang27/frond` 返回 200 | 改为真实仓库 |
| D8 | P1 | `curated-index.json:6` | submitUrl 同指向 `frond-app/frond-desktop/issues` | 404；真实 issue 入口 200 | 改为真实 issue 地址，或写“暂未开放” |
| D9 | P2 | `docs/NEXT_TASKS.md:14` | 226 文件 / 1535 通过 | 本次实测 229 文件 / 1564 通过 | 更新读数或改为“跑 `pnpm test`” |
| D10 | P2 | `docs/AI_FEATURES_PRD_2026-12.md:591` | 计划把 `SelectionActionPanel.vue` 改名 `ContextActionPanel.vue` | 实际新建的是 `AIActionPanel.vue`，命名已偏离 | 统一命名口径后再排期 |
| D11 | P2 | `README.md:11` | “接任意 OpenAI 兼容端点（含 Ollama 本地模型）” | 手填 `baseUrl` 确实可用、本地端点免 Key；但没有服务方预设/选择器，容易被读成“内置支持” | 保留能力，补“手填兼容端点”限定 |
| D12 | P1 | 仓库三处发布元数据 | `electron-builder.yml`/`dev-app-update.yml` 已指真实仓库，`package.json`/`curated-index.json` 仍指 404 占位 | 同一事实三种写法 | 一次性收敛到 `zhangzhengyang27/frond` |

> 补充：`docs/PROJECT_DOSSIER_2026-12-02.md` 是历史切片，B1–B6 状态已过期，本轮不作为验收依据；`docs/GAP_ANALYSIS_2026-10-07.md:49`“多预设”同样是旧状态。

---

## 4. 执行计划自身需要修正的假设

这些不是“文档过期”，是计划文本与 HEAD 代码的差异，直接影响 WP 拆解：

1. **WP3-02 不是从零开始。** 请求预览已显示模型、本地/远程、约 N 字、截断告警；`buildAIActionPrompt` 已是预览与发送的同源函数。真正缺的是：
   - 字数只算正文，不等于完整 prompt 字符数；
   - 没有“查看内容”弹层；
   - 结果区没有来源列表（文件路径/URL/笔记/剪贴板时间）。
2. **“无 replace/insert”不准确。** `AIActionPanel` 有 `插入` 能力，只是仅笔记页传 `allowInsert`；跨应用写回仍缺，但组件层不用重写。
3. **存在两条 prompt 构造路径。** 面板走 `ai:chat`（渲染端 build，支持 customActions），主进程 `runAIAction` 也 build 但不传 customActions。做 WP3/WP4 前必须收敛为一条，否则 Agent 与快捷动作会各算一套字符数、各用一套动作目录。
4. **`AIService.runAIAction` 目前不是主路径。** 面板不调用它；它若被 Agent 复用，需先补齐 customActions 与来源字段。
5. **插件动作没有现成挂点。** 现有插件协议只有命令（List/Form），没有 `contextActions`，也没有 `ai.run` 权限；WP2-03 是新增协议，不是扩展旧字段。
6. **MCP 完全无 Agent 接入面。** `McpTool` 只有 name/description/inputSchema，没有 annotations/风险字段；WP5-01 要先扩协议类型。

---

## 5. 决策门的关键冲突（必须先拍板）

计划要求 DG-1~DG-6 由用户选择。核验后发现三项与既有决策记录直接冲突，不能按“默认推荐”静默执行：

| 决策门 | 计划推荐 | 仓库既有决策 | 冲突说明 |
|---|---|---|---|
| DG-1 Provider | A：恢复多 Provider | **Decision-011（2026-09-20）明确立项 BYOM 多 provider** | 代码在 `3571404` 收敛为 DeepSeek 单配置，但没有对应的新决策记录；选 A 是回到既定决策，选 B 需要新增一条决策推翻 Decision-011 |
| DG-2 平台 | A：macOS 优先 | Release workflow 仅 macOS；Windows matrix 注释“暂停发布，避免分发未验证包” | 选 B 需要同时改 CI matrix、Windows 签名/热键/安装验证，工作量不止“beta 打包” |
| DG-6 签名 | A 有证书则签名 | **Decision-015（2026-12-03）：当前没有 Apple Developer 账号，按未签名准备** | 除非用户已拿到证书，否则只能选 B；且 Decision-014 明确“v0.3.0 后不再发小版本，攒到 v1.0” |
| DG-3 Agent 写权限 | B：笔记/提醒写入 + 逐次审批 | 现有 AI 面板已能写笔记/提醒（无 Agent 审批） | 选 B 的增量是“审批 + trace”，不是“新增写入能力” |
| DG-4 本地指标 | B：本地 SQLite，默认不上传 | README 承诺“无强制遥测、崩溃收集默认关闭” | 与定位一致，但需在设置页明确开关与清除入口 |
| DG-5 RAG | A：90 天后 | 单人维护；WP4 尚未开始 | 无冲突，属于排期选择 |

**另需注意**：WP7“公开 beta 与分发”与 Decision-014 的“攒到 v1.0 一次发”正面冲突。若用户坚持 WP7，需要同时改 Decision-014；否则 WP7 应降级为“发布演练”，不对外发版。

---

## 6. WP0-02 修复清单（2026-12-04 已执行，结果见 §9）

| 顺序 | 文件 | 改动 | 阻塞 |
|---|---|---|---|
| 1 | `package.json:9` | homepage → `https://github.com/zhangzhengyang27/frond` | 无 |
| 2 | `curated-index.json:6` | submitUrl → `https://github.com/zhangzhengyang27/frond/issues` | 无 |
| 3 | `README.md:21` | AI 段落按 DG-1 结果改写 | DG-1 |
| 4 | `README.md:34` | Windows 状态改为“已有 e2e 记录，未官方分发” | 无 |
| 5 | `README.md:11` | “任意 OpenAI 兼容端点”补“手填 baseUrl”限定 | DG-1 |
| 6 | `docs/POSITIONING.md:36` | 按 DG-1 改写，补当前边界 | DG-1 |
| 7 | `docs/AI_FEATURES_PRD_2026-12.md` | 文首加“已实现/未实现”状态块；修 33-34 行基线；处理 `aiAsk.ts`/`SelectionActionPanel.vue` 引用 | DG-1（仅状态块不依赖） |
| 8 | `docs/COMPETITIVE_LANDSCAPE_2026-12.md:148` | 加“应用内已部分实现”注记 | 无 |
| 9 | `docs/NEXT_TASKS.md:14` | 更新测试读数口径 | 无 |
| 10 | `docs/PLUGIN_DEVELOPMENT.md:340` 等 | 把 `frond-app/frond-desktop` 残留改成真实仓库；历史计划文档可加“历史”标注不逐条改 | 无 |
| 11 | `docs/SIGNING_MAC.md:95` | 该行是“待办记录”，修复后勾掉或改写 | 无 |

验收：`rg -n "frond-app/frond-desktop"` 零命中；所有外链 200 或明确“暂未开放”；README/POSITIONING 与 UI 一致。

---

## 7. 未决问题（需要用户回答）

1. **DG-1**：恢复多 Provider（A，回到 Decision-011），还是承认 DeepSeek 单配置并改文档（B，需新增决策）？
2. **DG-2**：90 天主战场是 macOS 单线（A），还是 macOS + Windows beta 双线（B）？
3. **DG-3**：Agent 写权限只读（A）、笔记/提醒 + 逐次审批（B）、还是文件写入/删除（C，计划明确 90 天不做）？
4. **DG-4**：本地指标是否按 B 执行（本地 SQLite、默认不上传、可导出/清空）？
5. **DG-5**：RAG 是否按 A 推迟到 90 天后？
6. **DG-6**：现在是否已有 Apple Developer 证书？没有则只能 B（未签名 beta），并与 Decision-014 一起决定是否对外发版。

---

## 8. 本轮边界

- WP0-01 阶段未改任何代码；WP0-02 只改了 1 行代码注释（`AutoUpdateService.ts` 的仓库说明），无逻辑改动。未 commit、未 push。
- 未跑 e2e / lint；`pnpm build` 与 `pnpm typecheck` 已绿。
- `snapshot-readings.mjs` 的“IPC 通道 0”是脚本未适配 `src/shared/ipc/*.ts` 拆分，人工统计为 383，不据此判断“没有 IPC”。
- `deliverables/` 为未跟踪目录，基线文档放这里，不进入版本库除非用户要求。

---

## 9. WP0-02 执行结果（2026-12-04）

### 9.1 决策结果

| 决策门 | 选择 |
|---|---|
| DG-1 | A 恢复多 Provider |
| DG-2 | B macOS + Windows beta 双线 |
| DG-3 | C 开放文件写入/删除（超出计划原定 90 天边界，WP4 需重设安全闸） |
| DG-4 | B 本地指标（按推荐） |
| DG-5 | A 90 天后做 RAG（按推荐） |
| DG-6 | B 未签名 beta |

### 9.2 改动文件（12 个，全部文档 / 元数据 / 注释）

| 文件 | 改动 |
|---|---|
| `package.json` | homepage → `https://github.com/zhangzhengyang27/frond` |
| `curated-index.json` | submitUrl → 真实 issue 入口 |
| `README.md` | AI 段落改为“DeepSeek 默认 + 手填兼容端点 + 10 个上下文动作”；Windows 状态改为“已有全量 e2e 记录，未分发”；Linux 单独成条 |
| `docs/POSITIONING.md` | 基础 AI 条目改为当前真实能力与边界；AI 平台化条目注明多 Provider 预设未恢复 |
| `docs/AI_FEATURES_PRD_2026-12.md` | 文首加 §0.0 已实现/未实现状态块；修正第 1 节 3 行基线；修正动作面板命名 |
| `docs/COMPETITIVE_LANDSCAPE_2026-12.md` | Context Actions 行加“应用内已部分实现”注记 |
| `docs/NEXT_TASKS.md` | 单测读数改为 229 文件 / 1564 通过 |
| `docs/PLUGIN_DEVELOPMENT.md` | 提交入口改为真实仓库 |
| `docs/RELEASE.md` | 占位仓库表述改为“旧占位仓库” |
| `docs/SIGNING_MAC.md` | homepage 待办标记为已完成 |
| `docs/RAYCAST_PARITY_PLAN_V5.md` | 更新链路项标注已修复 |
| `src/main/services/AutoUpdateService.ts` | 仅注释：旧占位仓库表述，无逻辑改动 |

### 9.3 验证

- `rg "frond-app/frond-desktop"`：`src/`、`docs/`、`README.md`、`package.json`、`curated-index.json` **零命中**；仅 `deliverables/` 中的审计记录引用该字符串。
- 外链：真实仓库 / issues / releases 均 HTTP 200；旧 homepage 404 已不再被引用。
- `package.json`、`curated-index.json` JSON 解析通过。
- 代码只改了一行注释，未重跑 typecheck/build（本轮 WP0-01 已全绿）；WP1 已完成并重跑全量（typecheck / 1580 tests / build / AI e2e 6 passed，见执行计划 WP1 记录）。

### 9.4 未做

- 未改 `docs/DECISIONS.md`：DG-1/DG-2 与既有 Decision-011/014 的冲突已在执行计划 §3.1 记录，正式决策条目建议在 WP1-01 / WP7 开工时补，避免同一决策写两遍。
- 未动 `docs/PROJECT_DOSSIER_2026-12-02.md`、`docs/GAP_ANALYSIS_2026-10-07.md` 等历史切片，只在偏差清单中标注“历史参考”。
