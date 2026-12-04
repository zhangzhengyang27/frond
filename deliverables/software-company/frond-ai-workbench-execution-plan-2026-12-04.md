# Frond 本地 AI 工作台执行计划

> 版本：1.0  
> 日期：2026-12-04  
> 适用仓库：`F:/publish/frond`  
> 当前基线：`main@3571404`，版本 tag `v0.3.0`  
> 目标读者：接手执行的 AI / 工程师  
> 文档性质：执行交接文档，不是产品宣传稿；优先级以本文为准，旧差距分析只作历史参考。

---

## 0. 给执行 AI 的硬性指令（先读）

你接手的是一个**已经具备启动器、插件、Quick Actions、SQLite、MCP 客户端和完整工程门禁**的 Electron 桌面项目。当前问题不是“缺一个聊天框”，而是缺少一条完整任务链：

> 选中对象 → 理解内容 → 调用工具 → 用户审批 → 完成任务 → 留下可审计记录。

执行时遵守以下规则：

1. **先读代码，再改代码。** 不要根据旧文档直接实现；`README.md`、`docs/POSITIONING.md`、`docs/AI_FEATURES_PRD_2026-12.md`、`docs/COMPETITIVE_LANDSCAPE_2026-12.md` 都存在与当前代码不一致的地方，本文第 2 节已列出已知偏差。
2. **第一轮只做 WP0，不改产品代码。** 完成基线核验、文档/仓库事实修复清单和决策门提问，向用户汇报后再继续。
3. **不要自动 commit，不要自动 push。** 用户没有明确要求时，只保留工作区改动并汇报 `git diff --stat`、测试结果和风险。若用户要求提交，按里程碑一次性提交，不要每个文件一个 commit。
4. **不要跳过决策门。** 遇到 DG-1 至 DG-6 必须让用户选择；用户说“按推荐执行”时才使用本文推荐项。
5. **不要用子代理代替核心实现。** 代码阅读、接口设计、关键改动和验证必须由主执行 AI 亲自完成；可以把独立资料检索交给子任务，但不得把核心实现整体转包。
6. **每个任务必须带测试。** 先写失败测试或至少先写验收断言，再实现；完成后跑 `pnpm typecheck`、相关 Vitest、相关 e2e、`pnpm build`。
7. **所有新 IPC 必须进契约。** 在 `src/shared/ipc/ai.ts` 增加类型，主进程用 `typedHandle` 注册，preload 显式转发；禁止新增裸 `ipcMain.handle`。
8. **所有新数据库迁移只能追加。** 当前最后迁移是 `035_launcher_link_previews.ts`；新迁移从 `036` 开始，必须幂等、只追加、不改旧迁移。
9. **安全边界不能绕。** 模型不能直接执行 shell；工具只能调用注册过的 `ToolSpec`；MCP 配置变更必须保留差分确认；插件永不下发 API Key。
10. **每完成一个 WP，更新本文末尾的“执行日志”，并给用户一份可复制的交接摘要。**

### 0.1 推荐执行顺序

```text
WP0 事实与信任底座
  → DG-1 Provider 决策 / DG-2 平台决策
  → WP1 Provider 与定位修复
  → WP2 Context Actions 端到端
  → WP3 真实内容提取与请求预览
  → WP4 工具注册表 + 只读 Agent
  → WP5 MCP 工具调用与审批
  → WP6 Daily Brief
  → WP7 公开 beta 与分发
  → WP8 本地指标与反馈
  → WP9 性能收口
  → 复盘，决定下一季度做 Workspace/RAG/生态
```

WP2、WP3 可以在 WP1 后并行；WP7、WP8 可以贯穿执行，但不要在 WP2/WP4 未稳定前做大规模推广。

---

## 1. 目标、用户与成功标准

### 1.1 一句话目标

把 Frond 从“本地优先的桌面工具集”升级为：

> **中文开发者的本地 AI 工作台：一个快捷键，搜到、选中、办完；数据在本地，模型自己选，执行前先给我看。**

### 1.2 目标用户

首选用户不是泛办公人群，而是：

- 中文开发者、技术型知识工作者；
- 同时使用浏览器、IDE、终端、笔记、IM；
- 重视本地数据、模型供应商自主、可审计执行；
- 愿意配置 API Key / 本地 Ollama，能接受插件与脚本；
- 对“搜索快”有要求，但更在意“少切应用、少复制粘贴、任务能完成”。

### 1.3 90 天成功标准

| 维度 | 目标 |
|---|---|
| 激活 | 新用户安装后 5 分钟内完成第一个动作；首日完成 ≥3 个动作 |
| Context Actions | 文本/文件/图片/URL 四类中至少三类可系统级触发；WAU 使用率 ≥30%；面板 p95 <150ms |
| Agent | 只读任务连续调用 ≥3 个工具；任务成功率 ≥50%；写操作 0 次无审批执行 |
| 内容可信 | 文件/网页/图片上下文能明确区分“读到正文”与“只有元数据”；请求预览字符数与真实发送一致 |
| 分发 | 至少一个可安装的 beta 包；安装说明、校验、反馈入口齐全；无 404 文档链接 |
| 质量 | 双端 typecheck、全量 Vitest、相关 e2e、build 全绿；关键路径有回归测试 |
| 性能 | idle 内存较 729MiB 降 ≥30%；热键 p95 <80ms；冷启动 <500ms（目标值，不是承诺） |

### 1.4 90 天不做

- 不做 Tauri/Rust 重写；
- 不做全量 Raycast Store 克隆；
- 不做无审批的写操作 Agent；
- 不做 AI 生成任意代码插件并直接执行；
- 不在个人任务链闭环前做团队、移动端、多人协作；
- 不把 AI Chat 做成首页；
- 不默认把笔记/文件/剪贴板内容上传云端；
- 不继续堆词典、颜色、二维码等单点工具。

---

## 2. 事实基线（执行前必须核验）

### 2.1 代码与工程

| 项 | 当前事实 | 证据 |
|---|---|---|
| 技术栈 | Electron 38 + electron-vite 4 + Vue 3.5 + TypeScript 5.9 + Pinia 2 + better-sqlite3 13 + Tailwind 4 | `package.json` |
| 进程结构 | main / preload / renderer / shared；插件 BrowserView 沙箱；文件索引 utilityProcess | `src/main/`、`src/preload/`、`src/renderer/`、`src/shared/` |
| 数据 | SQLite WAL + 35 个迁移；WebDAV AES-256-GCM 同步/备份 | `src/main/db/`、`src/main/launcher/dataSync.ts` |
| 测试 | 204 个单测文件、41 个 e2e spec；本次实测 1564 passed / 6 skipped / 2 todo；双端 typecheck 通过 | 本次执行命令 |
| 发布 | 最新 tag `v0.3.0`（2026-10-08）；之后已有 36 commits / 217 files 未发版；本地 main 比 origin/main 多 1 个提交 | `git log/tag` |
| 性能 | 冷启 674ms、热唤 3.8ms、键入 154–161ms（含 150ms 防抖）、约 729MiB/7 进程 | `docs/PERF_BASELINE.md` |

### 2.2 已经实现的能力

- 启动器：25 个第一方内联页、统一命令注册表、拼音/首字母/模糊/frecency、命令级热键、两段式 chords、deep link、链接预览。
- 插件：21 个内置插件、BrowserView 沙箱、声明式 List/Form、React SDK、`@raycast/api` 形状适配、CLI、远程索引、sha256、自动更新、权限差分确认。
- 内容：剪贴板四类历史 + OCR + 二维码；文件 FTS5 独立索引；截图 OCR 索引；笔记/提醒/日历；代码片段触发词/动态占位符。
- AI：统一 `AIActionPanel`、10 个内置动作、6 类上下文、自定义动作、Markdown、停止/重试/继续问、前台应用/窗口标题上下文、Windows SendKeys 划词兜底。
- 自动化：cron + `ai`/`plugin`/`copyText`/`openUrl`/`app`/`system` 动作。
- 安全：typed IPC、插件沙箱、导航/权限守卫、SSRF/DNS pinning、API Key 加密、MCP 配置差分确认。

### 2.3 明确未实现 / 边界

| 能力 | 当前边界 | 证据 |
|---|---|---|
| Provider | UI 已收敛为 DeepSeek 单配置入口；旧 OpenAI/Ollama provider 会迁回 DeepSeek；底层仍可手填 OpenAI 兼容 baseUrl | `src/shared/ai.ts:200-215`；`AISection.vue:101-109,190-205` |
| 文件上下文 | 只发送路径/文件名，不读正文 | `src/shared/aiActions.ts:392-397,503-519` |
| URL 上下文 | 只发送标题 + URL，不抓正文 | 同上 |
| 图片上下文 | 只发送 OCR 文本，不发原图；无视觉模型路由 | 同上 |
| 跨应用写回 | 只有复制/存笔记/建提醒/继续问；无 replace/insert | `AIActionPanel.vue` |
| Agent | 无 `tools/tool_calls`、无规划/观察/重试/审批/追踪 | `AIService.ts:204-218` |
| MCP | 仅 stdio 客户端；工具只进根搜索手动执行；无 HTTP/OAuth、annotations、AI tool calling | `src/main/services/mcp/` |
| Workspace/记忆/RAG | 无项目级记忆、embedding、跨库召回、统一引用 | 全仓无相关业务实现 |
| 插件 AI API | 无 `aiActions`、`ai.run`、Menu Bar、Background Refresh | `src/shared/plugin-protocol.ts`、`PLUGIN_DEV.md` |
| 事件自动化 | 只有 cron；无剪贴板/文件/应用启动/URL 触发 | `src/shared/automation.ts:16-28` |
| Windows | 有全量 e2e 记录（118 passed/8 skipped），但无官方安装包；默认 Alt+Space 有系统冲突风险 | `docs/NEXT_TASKS.md`；`src/main/launcher/hotkeys.ts` |

### 2.4 公开市场信号（不是代码验收标准）

截至 2026-12-04：

- GitHub `zhangzhengyang27/frond`：0 star / 0 fork / 0 release download / 0 issue；
- 最新 release `v0.3.0`，公开贡献者仅本人两个账号；
- `curated-index.json` 为空；`OFFICIAL_INDEX_URL = ''`；
- `package.json` homepage 与 `curated-index.json` submitUrl 指向不存在的 `frond-app/frond-desktop`（404）；
- README 仍写 Windows 未真机验证，但 `NEXT_TASKS` 已有 Windows 全量 e2e 记录。

**解释边界**：这些只说明公开验证弱、生态冷启动未发生，不等于真实用户为 0；不要拿 star 数当产品质量指标，也不要用“0 issue”推断“没有 bug”。

### 2.5 文档与工具陷阱

1. `README.md:21` 仍写 DeepSeek / 通义 / Ollama 预设；当前 UI 只有 DeepSeek 配置入口。执行前先决定 DG-1，再改文档。
2. `AI_FEATURES_PRD_2026-12.md:32-38` 仍写“无 Markdown/停止/重生成、划词仅 macOS/四动作”；当前已实现，不要照旧实现。
3. `COMPETITIVE_LANDSCAPE_2026-12.md:148-157` 仍把 Context Actions、Agent、Workspace 全列为缺口；Context Actions 的**应用内版本**已部分实现，真正的缺口是系统级捕获、真实内容与插件动作。
4. `PROJECT_DOSSIER_2026-12-02.md` 是历史切片；B1/B2/B3/B4/B6 已完成，不要按旧状态排期。
5. `node scripts/recovery/snapshot-readings.mjs --tests` 在 Windows 可能因 `spawnSync npx ENOENT` 失败；改用：
   ```bash
   pnpm exec vitest run --reporter=json --outputFile=C:/Users/ADMINI~1/AppData/Local/Temp/frond-vitest-readings.json
   ```
6. 该脚本在 IPC 契约拆分后可能把通道数读成 0；不要据此判断“没有 IPC”。以 `src/shared/ipc/*.ts` 为准。
7. `pnpm test:e2e` 需要先 `pnpm build`，并且需要 GUI 环境；受限环境先跑 `pnpm test:e2e:smoke`。
8. `FROND_E2E=1` 会旁路插件/MCP 确认闸，只能用于测试；不要在生产构建中开启。

---

## 3. 决策门（必须让用户选择）

### DG-1 Provider 策略

| 选项 | 内容 | 推荐 |
|---|---|---|
| A | 恢复多 Provider：DeepSeek 默认，支持 OpenAI 兼容、Ollama、LM Studio、OpenRouter、自定义端点；增加 tools/vision/embedding 能力标记 | **推荐**，与“BYOM/本地优先”定位一致 |
| B | 维持 DeepSeek 单配置，修改 README/POSITIONING，不再宣传多 Provider | 可选，但会削弱差异化 |

**默认执行**：A。DeepSeek 保持默认，不增加用户首次配置负担；本地端点免 Key。

### DG-2 平台策略

| 选项 | 内容 | 推荐 |
|---|---|---|
| A | macOS 优先，Windows 只做构建/热键回归 | 资源不足时选 A |
| B | macOS + Windows beta 双线，Windows 升为 P0 | 有 Windows 真机与发布能力时选 B |

**默认执行**：B 仅在用户明确要 Windows 用户时启用；否则 A，避免 90 天同时打两场仗。

### DG-3 Agent 写权限

| 选项 | 内容 | 推荐 |
|---|---|---|
| A | 90 天只做只读 Agent | 最稳 |
| B | 只读 + 笔记/提醒写入，逐次审批 | **推荐**，能验证“办完”价值 |
| C | 开放文件写入/删除 | 90 天内不做 |

**默认执行**：B，但写入必须逐次确认，删除/外部发送二次确认。

### DG-4 本地指标

| 选项 | 内容 | 推荐 |
|---|---|---|
| A | 完全不收集 | 无法验证 |
| B | 本地 SQLite 记录，默认不上传，用户可导出/删除 | **推荐** |
| C | 默认匿名上传 | 与本地优先定位冲突 |

**默认执行**：B。

### DG-5 RAG 时机

| 选项 | 内容 | 推荐 |
|---|---|---|
| A | 90 天后做 | **推荐**，先闭合 Agent |
| B | 与 Agent 并行 | 仅在有额外人力时 |

**默认执行**：A。

### DG-6 签名策略

| 选项 | 内容 | 推荐 |
|---|---|---|
| A | 申请 Apple Developer，签名/公证 | 有预算时推荐 |
| B | 未签名 beta，明确安装说明，关闭自动更新 | 无证书时唯一诚实选项 |

**默认执行**：A 若有证书；否则 B，并在 README/Release 明确写“未签名”。

### 3.1 决策结果（2026-12-04，用户拍板）

| 决策门 | 选择 | 影响 |
|---|---|---|
| DG-1 | **A 恢复多 Provider** | WP1-01 按 A 执行；需补一条决策记录，说明 `3571404` 的单配置收敛被推翻，回到 Decision-011 |
| DG-2 | **B macOS + Windows beta 双线** | Windows 升 P0；需恢复 `release.yml` 的 win matrix，补安装包、热键冲突、SmartScreen 与真机回归 |
| DG-3 | **C 开放文件写入/删除** | **超出本文原定 90 天边界**；WP4 必须先补路径白名单、逐次审批、删除二次确认、写前备份，再谈工具 |
| DG-4 | **B 本地指标**（未反对，按推荐） | WP8 按本地 SQLite、默认不上传、可导出/清空执行 |
| DG-5 | **A 90 天后做 RAG**（未反对，按推荐） | 本季度不做 embedding / 跨库召回 |
| DG-6 | **B 未签名 beta** | 与 Decision-015 一致；WP7 明确“未签名”、关闭自动更新、提供 SHA256SUMS 与安装说明 |

> **冲突提示**：DG-2 与 Decision-014「v0.3.0 后攒到 v1.0 一次发」冲突，执行 WP7 前必须先修订 Decision-014；DG-3 与本文 §1.4「90 天不做文件写入/删除」及 WP4-02「只读 Agent」冲突，执行 WP4 前必须先改 WP4 范围与安全边界，不能按旧 WP4 直接施工。

---

## 4. 工作分解与依赖

### 4.1 依赖图

```mermaid
flowchart TD
  WP0[WP0 事实与信任底座] --> DG[DG-1/2 决策]
  DG --> WP1[WP1 Provider 与定位修复]
  WP1 --> WP2[WP2 Context Actions 端到端]
  WP1 --> WP3[WP3 真实内容提取]
  WP2 --> WP4[WP4 工具注册表 + 只读 Agent]
  WP3 --> WP4
  WP4 --> WP5[WP5 MCP 工具调用与审批]
  WP4 --> WP6[WP6 Daily Brief]
  WP0 --> WP7[WP7 公开 beta 与分发]
  WP0 --> WP8[WP8 本地指标]
  WP2 --> WP9[WP9 性能收口]
  WP4 --> WP9
```

### 4.2 任务总表

| ID | 任务 | 优先级 | 量级 | 依赖 | 核心验收 |
|---|---|---|---|---|---|
| WP0-01 | 基线冻结与事实核验 | P0 | S | 无 | 基线表 + 命令输出 + 文档偏差清单 |
| WP0-02 | 仓库/文档事实修复 | P0 | S | WP0-01 | 404 链接清零；README/定位与代码一致 |
| WP1-01 | Provider 决策落地 | P0 | M | DG-1 | DeepSeek 默认；本地端点可用；旧配置迁移 |
| WP1-02 | 模型能力标记 | P1 | S | WP1-01 | tools/vision/embedding 标记可配置 |
| WP2-01 | 统一 Context Action Panel | P0 | M | WP1 | 6 类上下文、动作分组、键盘可用 |
| WP2-02 | 系统级捕获 | P0 | M | WP2-01 | 文本/文件/URL 至少三类可触发 |
| WP2-03 | 插件 Context Actions | P1 | M | WP2-01 | 声明式动作、权限过滤、Key 不下发 |
| WP3-01 | 文件/URL 内容提取 | P0 | M | WP1 | 真实正文或明确“仅元数据” |
| WP3-02 | 请求预览与来源 | P0 | S | WP3-01 | 预览字符数=实际发送；来源可见 |
| WP4-01 | ToolSpec 注册表 | P0 | M | WP2/WP3 | 只读工具 6 个以上；风险标注 |
| WP4-02 | 只读 Agent 环 | P0 | L | WP4-01 | 连续 3 工具；可停止；可追踪 |
| WP4-03 | Agent UI/审批/追踪 | P0 | M | WP4-02 | 步骤卡、审批卡、trace 可查看 |
| WP5-01 | MCP HTTP/annotations | P1 | L | WP4 | HTTP 可连；未知标注默认写 |
| WP5-02 | MCP 工具审批 | P1 | M | WP5-01 | allow/ask/disable；逐次确认 |
| WP6-01 | Daily Brief | P1 | M | WP4/WP5 | 3 个预置；通知/笔记输出 |
| WP7-01 | 公开 beta 与分发 | P0 | M | WP0 | 可安装；无 404；反馈入口 |
| WP8-01 | 本地指标 | P1 | M | WP0 | 默认不上传；可导出/删除 |
| WP9-01 | 性能收口 | P1 | M | WP2/WP4 | idle -30%；热键 p95 <80ms |

> 量级：S ≤ 2 天，M ≤ 1 周，L > 1 周。单人维护时，WP5/WP6/WP8 可顺延到 90 天后，但 WP2/WP4 必须优先。

---

## 5. 任务详情

### WP0-01 基线冻结与事实核验

**目标**：让执行 AI 和用户对“当前到底有什么”达成一致，避免按旧文档实现。

**步骤**：

1. 阅读：
   - `README.md`
   - `docs/POSITIONING.md`
   - `docs/ROADMAP.md`
   - `docs/IA_V2.md`
   - `docs/PROJECT_DOSSIER_2026-12-02.md`
   - `docs/AI_FEATURES_PRD_2026-12.md`
   - `docs/COMPETITIVE_LANDSCAPE_2026-12.md`
   - `docs/NEXT_TASKS.md`
   - `docs/DECISIONS.md`
2. 执行并保存输出：
   ```bash
   git status --short
   git log -8 --oneline --decorate
   git tag --sort=-creatordate | head -10
   node scripts/recovery/snapshot-readings.mjs
   pnpm typecheck
   pnpm exec vitest run --reporter=json --outputFile=C:/Users/ADMINI~1/AppData/Local/Temp/frond-vitest-readings.json
   ```
3. 抽核以下代码：
   - `src/shared/aiActions.ts`
   - `src/main/services/AIService.ts`
   - `src/main/services/mcp/client.ts`、`store.ts`、`protocol.ts`
   - `src/main/utils/selectionCapture.ts`
   - `src/main/launcher/hotkeys.ts`
   - `src/renderer/src/launcher/components/AIActionPanel.vue`
   - `src/renderer/src/views/settings/AISection.vue`
4. 填写“基线表”和“文档偏差清单”。

**交付物**：一份 `EXECUTION_BASELINE.md`（可放 `deliverables/software-company/`，不提交除非用户要求），包含日期、命令、读数、偏差、未决问题。

**验收**：所有命令有输出；测试结果与本文基线一致或明确说明差异；列出至少 5 处文档/代码偏差。

**回滚**：无代码改动。

---

### WP0-02 仓库/文档事实修复

**目标**：让公开仓库、README、定位文档与代码一致，恢复信任。

**步骤**：

1. 修复 `package.json` 的 `homepage`：改为真实仓库 `https://github.com/zhangzhengyang27/frond`。
2. 修复 `curated-index.json` 的 `submitUrl`：指向真实 issue/提交入口；若暂无入口，写明确的“暂未开放”而不是 404。
3. 更新 `README.md`：
   - AI 段落改为当前真实能力；
   - Windows 状态改为“已有 e2e 记录，未官方分发”；
   - 删除或标注“多 Provider 预设”若 DG-1 选 B。
4. 更新 `docs/POSITIONING.md`：
   - 当前 AI 能力与边界；
   - 若 DG-1 选 A，写“DeepSeek 默认 + 可选兼容端点”；
   - 若 DG-1 选 B，删除多 Provider 承诺。
5. 给 `docs/AI_FEATURES_PRD_2026-12.md` 加“已实现/未实现”状态块，避免后来者按旧基线开发。
6. 给 `docs/COMPETITIVE_LANDSCAPE_2026-12.md` 加“Context Actions 已部分实现”的注记。

**验收**：

- `rg -n "frond-app/frond-desktop"` 零命中；
- README/POSITIONING 不再出现未实现的多 Provider 承诺；
- Windows 状态不再自相矛盾；
- 所有公开链接返回 200 或明确“暂未开放”。

**回滚**：只改文档/metadata，可单独 revert。

---

### WP1-01 Provider 决策落地

**目标**：让“模型自主”成为真实产品能力，而不是文档口号。

**若 DG-1 选 A（推荐）**：

1. 扩展 `src/shared/ai.ts`：
   - `AIProviderPreset` 恢复 `openai`、`ollama`、`lmstudio`、`openrouter`、`custom`；
   - 每个 provider 标注 `keyRequired`、`modelsPath`、`capabilities`；
   - `AIConfig` 增加 `provider`、`capabilities`（可缺省，兼容旧配置）。
2. 设置页 `AISection.vue`：
   - 服务方选择器；
   - 本地端点显示“无需 Key”；
   - 模型列表拉取；
   - 错误提示区分 401/404/网络/端点不可达。
3. 主进程 `AIService.ts`：
   - 按 provider 解析 `baseUrl`/`modelsPath`；
   - 保持 Key 加密、脱敏回传；
   - 旧配置迁移：`deepseek-chat` → `deepseek-flash`；旧 OpenAI/Ollama 不再强制迁回 DeepSeek。
4. 测试：
   - provider 目录完整性；
   - 本地端点免 Key；
   - 旧配置迁移；
   - Key 不出现在渲染端；
   - 端点守卫。

**若 DG-1 选 B**：只做文档收敛，删除多 Provider 承诺；在 POSITIONING 说明“DeepSeek 单配置是刻意选择”。

**验收**：

- DeepSeek 默认可用；
- Ollama `http://127.0.0.1:11434/api/tags` 可拉模型；
- 切换 provider 后 baseUrl/model 正确；
- 旧配置不丢失；
- 文档与 UI 一致。

**回滚**：保留 DeepSeek 默认路径；Provider 选择器可 feature flag 关闭。

---

### WP1-02 模型能力标记

**目标**：为 Agent/RAG/视觉提供可靠路由，不猜模型能力。

**步骤**：

1. 在 `AIConfig`/`AIModelPreset` 增加：
   ```ts
   capabilities?: {
     tools?: boolean
     vision?: boolean
     embedding?: boolean
     contextWindow?: number
   }
   ```
2. 设置页允许用户勾选；不要自动探测后静默改写。
3. Agent 选择模型时：
   - `supportsTools` 为 false → 降级为普通问答 + 建议动作；
   - `supportsVision` 为 false → 图片只走 OCR；
   - 无 embedding → RAG 走 FTS5 关键词。
4. 测试：能力缺失、能力误标、降级路径。

**验收**：模型不支持工具时不出现“假 Agent”；UI 明确显示能力。

---

### WP2-01 统一 Context Action Panel

**目标**：把现有 `AIActionPanel` 升级为统一的“上下文动作面板”，AI 只是其中一类动作。

**步骤**：

1. 检查现有 `AIActionPanel.vue`、`aiActions.ts`：
   - 已有 10 个动作、6 类上下文；
   - 已有键盘导航、请求预览、流式结果、复制/存笔记/建提醒/继续问。
2. 扩展动作分组：
   - `ai`：解释/翻译/总结/改写/润色/缩短/代码/标题；
   - `organize`：提取待办/存笔记/建提醒；
   - `system`：打开/在 Finder/Explorer 中显示/复制路径/压缩；
   - `plugin`：插件声明的上下文动作；
   - `custom`：用户自定义。
3. 动作过滤：
   - 只显示适用于当前上下文且有可用内容的动作；
   - 插件动作按 `contextTypes` 过滤；
   - 不可用动作不显示，不要“点了才报错”。
4. UI：
   - 键盘 ↑↓/Enter/Esc/数字快捷；
   - 动作分组标题；
   - 请求预览：模型、本地/远程、字符数、是否截断；
   - 结果区：复制/存笔记/建提醒/继续问/换动作。
5. 测试：动作过滤、键盘、空内容、插件动作、错误态。

**验收**：6 类上下文均有可用动作；面板 p95 <150ms；不出现空动作或必失败动作。

**回滚**：保留旧 `AIActionPanel` 作为 fallback；新面板 feature flag。

---

### WP2-02 系统级捕获

**目标**：在任意应用里选中对象就能触发，而不是先打开 Frond。

**步骤**：

1. 文本：
   - 复用 `src/main/utils/selectionCapture.ts` 的“模拟复制 + 全格式快照/还原”；
   - macOS 需要辅助功能权限；Windows 用 PowerShell SendKeys 兜底；
   - 失败时给可解释通知。
2. 文件/文件夹：
   - macOS：AppleScript 获取 Finder selection；
   - Windows：PowerShell + Shell.Application 获取 Explorer selection；
   - 返回路径、名称、类型、大小。
3. 图片：
   - 从 Finder/Explorer 选中图片路径；
   - 或从剪贴板图片；
   - 只做 OCR，视觉模型另开能力。
4. URL：
   - 复用 `BrowserTabsService` 获取当前浏览器标签；
   - 无权限时回退“复制 URL 后触发”。
5. 敏感应用黑名单：
   - 密码管理器、银行、终端、游戏默认不触发；
   - 设置页可覆盖；
   - 失败/跳过要有日志，不静默。
6. 剪贴板：
   - 捕获前后快照；
   - 恢复时不要写入剪贴板历史；
   - 加 `suppressClipboardHistory` 标记或内部暂停。

**涉及文件**：

- `src/main/utils/selectionCapture.ts`
- `src/main/launcher/hotkeys.ts`
- `src/main/launcher/runtime.ts`
- `src/main/launcher/ipc.ts`
- `src/renderer/src/launcher/LauncherApp.vue`
- `src/renderer/src/launcher/components/AIActionPanel.vue`
- `src/shared/aiActions.ts`

**验收**：

- Chrome/VS Code/Word 或 WPS 中选中文本可触发；
- Finder/Explorer 选中文件可触发；
- 浏览器标签 URL 可触发；
- 剪贴板历史不被污染；
- 敏感应用默认不触发；
- 失败有原因。

**回滚**：系统捕获 feature flag 默认关闭；文本路径保持原样。

---

### WP2-03 插件 Context Actions

**目标**：让插件贡献“选中即办”的动作，但不把原始上下文和 Key 交给插件。

**步骤**：

1. 在 `plugin.json` 增加可选：
   ```json
   {
     "contextActions": [
       {
         "id": "summarize-issue",
         "title": "总结 Issue",
         "contexts": ["text", "url"],
         "prompt": "总结这个 Issue 的背景、阻塞和下一步：{{selection}}",
         "output": "preview"
       }
     ],
     "permissions": ["ai.run"]
   }
   ```
2. 宿主执行 prompt 动作；插件拿不到原始上下文和 Key。
3. 需要动态逻辑的插件，后续再加 `launcherApi.ai.run({ prompt, context })`；本期不做。
4. 插件市场显示“AI”标记和“会把内容发送到模型”提示。
5. 权限：
   - `ai.run` 单独列出；
   - 未声明权限拒绝；
   - 每插件每分钟限流；
   - 安装/更新时显示权限 diff。
6. 测试：声明式动作、上下文过滤、权限拒绝、限流、Key 不下发。

**涉及文件**：

- `src/shared/plugin-protocol.ts`
- `src/preload/plugin.ts`
- `src/main/launcher/runtime.ts`
- `src/main/launcher/ipc.ts`
- `packages/frond-plugin-sdk/src/index.ts`
- `PLUGIN_DEV.md`

**验收**：示例插件能声明“总结选中文本”；未声明 `ai.run` 被拒；Key 不出现在插件进程。

**回滚**：不支持 `contextActions` 的旧插件完全不受影响。

---

### WP3-01 文件/URL 内容提取

**目标**：让“分析文件/总结网页”真的读到内容，而不是只拿路径/标题。

**步骤**：

1. 定义统一提取接口：
   ```ts
   interface ExtractedContext {
     kind: 'text' | 'file' | 'url' | 'image' | 'clipboard' | 'note'
     text: string
     sources: AIContextSource[]
     truncated: boolean
     note?: string
   }
   ```
2. 文件：
   - 支持 `.txt/.md/.json/.yaml/.yml/.ts/.js/.tsx/.jsx/.py/.go/.rs/.java/.css/.html` 等文本类型；
   - 最大 2MB；UTF-8；二进制返回“仅元数据”；
   - PDF/docx 先明确“未支持正文”，不要假装读过；后续再评估解析库。
3. URL：
   - 复用 `netGuard`/DNS pinning；
   - 1MB 上限、8s 超时、逐跳重定向校验；
   - 优先正文提取；失败则返回标题+URL，并明确标注“未抓取正文”。
4. 图片：
   - 默认 OCR；
   - 配置了 vision 能力的模型才允许发原图；本期可后置。
5. 截断：
   - 默认 3000 字；用户可“发送全文”，但显示字符数；
   - 截断必须让模型知道。

**涉及文件**：

- `src/shared/aiActions.ts`
- `src/main/services/AIService.ts`
- 新增 `src/main/ai/context/`（或 `src/main/services/aiContext.ts`）
- `src/renderer/src/launcher/components/AIActionPanel.vue`

**验收**：

- 文件动作能回答正文问题；
- URL 动作能总结正文，或明确说“只有标题/URL”；
- 不把二进制当文本；
- 网络失败有可解释错误；
- 不绕过 SSRF 守卫。

**回滚**：提取失败回退原有元数据路径，并显示“仅元数据”。

---

### WP3-02 请求预览与来源

**目标**：用户知道“将发送什么、发到哪、用了哪些来源”。

**步骤**：

1. 请求预览显示：
   - 模型名；
   - provider；
   - 本地/远程；
   - 字符数；
   - 是否截断；
   - “查看内容”弹层（前 500 字 + 来源）。
2. 结果区显示来源：
   - 文件路径；
   - URL；
   - 笔记标题；
   - 剪贴板时间；
   - 截图 OCR。
3. 预览字符数必须与 `buildAIActionPrompt` 实际发送一致；不要两套计算。
4. 远程请求必须显示 provider；本地模式不得发网络请求。
5. 测试：预览/实际一致、截断提示、来源显示、本地零网络。

**验收**：用户能在发送前看到内容摘要；结果能追溯来源；无来源时不伪造。

---

### WP4-01 ToolSpec 注册表

**目标**：把命令、插件动作、MCP 工具统一成模型可调用的工具，并带风险等级。

**步骤**：

1. 新增共享类型（建议 `src/shared/aiTools.ts`）：
   ```ts
   type ToolRisk = 'read' | 'write' | 'destructive' | 'external'
   interface AIToolSpec {
     name: string
     title: string
     description: string
     inputSchema: Record<string, unknown>
     risk: ToolRisk
     source: 'command' | 'plugin' | 'mcp' | 'builtin'
     execute(args: unknown, ctx: AIToolContext): Promise<AIToolResult>
   }
   ```
2. 首批只读工具：
   - `notes.search`
   - `notes.get`
   - `snippets.search`
   - `clipboard.recent`
   - `calendar.today`
   - `reminders.list`
   - `focus.stats`
   - `files.search`
3. 工具参数必须 JSON Schema 校验；多余字段丢弃。
4. 工具执行必须有超时、结果大小上限、错误归一化。
5. 不允许模型传 shell 命令；不允许动态 `eval`。
6. 测试：schema、风险、超时、错误、未知工具。

**验收**：至少 6 个只读工具可用；每个工具有风险标注；未知工具被拒绝。

---

### WP4-02 只读 Agent 环

**目标**：让 AI 能规划、调用工具、观察结果、失败重试，而不是只回答。

**步骤**：

1. 新增 `src/main/ai/agent/`：
   - `runner.ts`
   - `state.ts`
   - `approval.ts`
   - `trace.ts`
2. 状态机：
   ```text
   idle → planning → awaiting_approval → executing → observing
        → (retry | next step | done | failed | cancelled)
   ```
3. 限制：
   - 最多 8 步 / 12 次工具调用 / 2 分钟；
   - 读工具自动执行；
   - 写/外部工具逐次确认；
   - 破坏性操作二次确认；
   - 用户停止 1 秒内生效。
4. 模型调用：
   - 规划阶段非流式，`tools` 传给 OpenAI 兼容端点；
   - 解析 `tool_calls`；
   - 工具结果作为 `tool` 消息回传；
   - 最终回答流式。
5. 模型不支持 tools：
   - 降级为普通回答 + 建议动作；
   - 不伪装 Agent。
6. 测试：
   - 连续 3 工具；
   - 工具失败/重试；
   - 停止；
   - 无 tools 模型降级；
   - 循环上限。

**验收**：一个任务能连续调用 ≥3 个只读工具；失败能重试或安全终止；不出现无限循环。

**回滚**：`ai.agent.enabled` 默认关闭；聊天路径不变。

---

### WP4-03 Agent UI、审批与追踪

**目标**：让用户看得见 AI 在做什么，并能拒绝/停止。

**步骤**：

1. AI 页增加“任务模式”开关或独立 Agent 入口。
2. 步骤卡：
   - 第 N 步、工具名、参数摘要、状态（等待/执行/成功/失败）。
3. 审批卡：
   - 工具名、参数、影响、允许一次/本工作区总是允许/拒绝。
4. 结果区：
   - 最终回答；
   - 来源；
   - 执行了哪些操作；
   - 可撤销的写操作（后续）。
5. 任务记录：
   - 本地 SQLite；
   - 可查看/导出/删除；
   - 敏感参数脱敏。
6. 测试：审批、拒绝、停止、trace 持久化、脱敏。

**验收**：写操作 100% 经过审批；拒绝后任务可安全终止；trace 可查看/删除。

---

### WP5-01 MCP HTTP 与 annotations

**目标**：让 MCP 从“手动 stdio 命令”升级为 Agent 可用的工具来源。

**步骤**：

1. 扩展 `McpServerConfig`：
   ```ts
   transport: 'stdio' | 'http'
   url?: string
   headers?: Record<string, string>
   ```
2. `mcp/client.ts`：
   - 保留 stdio；
   - 增加 HTTP/Streamable HTTP；
   - 复用网络守卫、超时、响应体上限；
   - OAuth 可后置，但接口留位。
3. 解析 `annotations`：
   - `readOnlyHint` → read；
   - `destructiveHint` → destructive；
   - 无标注默认 write/ask。
4. 工具策略：
   - per-tool `allow | ask | disable`；
   - 默认只读 allow，其余 ask；
   - 设置页可改。
5. 测试：HTTP 连接、annotations、未知标注、超时、恶意工具名。

**验收**：至少一个 HTTP MCP 可连接；工具能进 Agent；未知标注默认需要确认。

**回滚**：保留 stdio 手动路径；HTTP feature flag。

---

### WP5-02 MCP 工具审批

**目标**：把 MCP 工具接入 Agent，但保留用户控制。

**步骤**：

1. MCP 工具注册为 `AIToolSpec`，`source: 'mcp'`。
2. 审批 UI 显示：
   - server 名；
   - tool 名；
   - 参数；
   - 风险；
   - 目标（本地/远程）。
3. 审批结果写 trace；拒绝后模型收到“用户拒绝”，可继续或终止。
4. 每个 server 有连接状态、工具列表、错误日志。
5. 测试：allow/ask/disable、拒绝、超时、连接断开。

**验收**：MCP 工具不会绕过审批；配置变更仍需差分确认。

---

### WP6-01 Daily Brief

**目标**：用现有日历/提醒/专注/笔记数据做出第一个“多步任务”杀手场景。

**步骤**：

1. 扩展 `AutomationAction`：
   ```ts
   | {
       type: 'aiDigest'
       template: 'morning' | 'evening' | 'weekly' | 'custom'
       sources: Array<'calendar' | 'reminders' | 'focus' | 'notes'>
       prompt?: string
       output: 'notification' | 'note'
     }
   ```
2. 预置：
   - 每日 9:00 今日简报；
   - 每日 18:30 复盘；
   - 每周五 18:00 周报。
3. 数据只读；输出通知/笔记；失败可见。
4. 默认不调用远程模型；远程需设置允许。
5. 测试：模板、上下文收集、无权限、失败、输出。

**验收**：一键启用；简报包含日程/提醒/专注；来源可点击；不编造。

---

### WP7-01 公开 beta 与分发

**目标**：让用户能安装、能升级、能反馈，而不是只有源码。

**步骤**：

1. 修复 `package.json` homepage、`curated-index.json` submitUrl、README 链接。
2. 若 DG-6 选 A：
   - 配置 Developer ID；
   - 签名/公证；
   - 验证自动更新。
3. 若 DG-6 选 B：
   - 明确“未签名 beta”；
   - 关闭自动更新；
   - 提供 `SHA256SUMS` 和安装说明；
   - 不冒充正式版。
4. 发布资产：
   - macOS arm64/x64；
   - Windows beta 若 DG-2 选 B；
   - `latest-mac.yml` / `latest.yml`；
   - release notes。
5. 公开入口：
   - README 顶部截图/GIF；
   - 3 分钟 demo；
   - issue 模板；
   - 反馈渠道。
6. 测试：`pnpm release:preflight -- --strict`、`pnpm build:mac`/`build:win`、smoke e2e。

**验收**：干净机器可安装；链接无 404；安装说明清晰；反馈入口可用。

---

### WP8-01 本地指标与反馈

**目标**：在不违背本地优先的前提下，获得产品验证数据。

**步骤**：

1. SQLite 新表 `metrics_events`：
   ```sql
   id, event, props_json, created_at
   ```
2. 事件：
   - `app_launch`
   - `action_completed`
   - `context_action_opened`
   - `context_action_completed`
   - `agent_task_started`
   - `agent_task_completed`
   - `agent_approval_rejected`
   - `provider_switched`
   - `mcp_tool_called`
3. 默认只存本地；不自动上传；用户可导出 JSON、清空。
4. 设置页增加“本地使用统计”区块。
5. 测试：默认零网络、导出、清空、保留期。

**验收**：能回答“有多少人用了 Context Actions/Agent”；不收集正文/路径/密钥。

---

### WP9-01 性能收口

**目标**：避免 Agent/RAG 把启动器核心体验拖慢。

**步骤**：

1. 先测基线：冷启、热键 p95、键入 p95、idle 内存、进程分布。
2. 优化：
   - BrowserView 懒加载/回收；
   - 隐藏窗口复用；
   - 文件索引/AI 提取/RAG 放 utility process；
   - 关闭不必要的后台轮询；
   - 启动插件延迟播种。
3. 预算：
   - idle 内存较 729MiB 降 ≥30%；
   - 热键 p95 <80ms；
   - 冷启动 <500ms；
   - 键入 p95 <200ms。
4. 测试：`e2e/perf-baseline.spec.mjs`、`e2e/perf-results.spec.mjs`。
5. 不达标不宣称“轻量”。

**验收**：预算达标或有明确未达标原因；性能基线归档。

---

## 6. 关键接口与数据设计

### 6.1 AIContext

现有 `AIContext` 已支持 text/file/image/url/clipboard/note；建议增加：

```ts
interface AIContextSource {
  kind: 'file' | 'url' | 'note' | 'clipboard' | 'ocr' | 'app'
  label: string
  path?: string
  url?: string
  noteId?: string
  timestamp?: number
}
```

不要在 `AIContext` 里塞原始 HTML/二进制；提取后再进 prompt。

### 6.2 ToolSpec

```ts
type ToolRisk = 'read' | 'write' | 'destructive' | 'external'

interface AIToolSpec {
  name: string
  title: string
  description: string
  inputSchema: Record<string, unknown>
  risk: ToolRisk
  source: 'builtin' | 'command' | 'plugin' | 'mcp'
  execute(args: unknown, ctx: AIToolContext): Promise<AIToolResult>
}
```

### 6.3 Agent 事件

```ts
type AgentEvent =
  | { type: 'plan'; steps: string[] }
  | { type: 'step'; index: number; tool: string; args: unknown; status: 'running' | 'ok' | 'error' }
  | { type: 'approval'; tool: string; args: unknown; risk: ToolRisk }
  | { type: 'delta'; text: string }
  | { type: 'done'; text: string; traceId: string }
  | { type: 'error'; message: string }
```

### 6.4 数据库迁移

90 天内新增：

- `036_ai_agent_traces.ts`：
  ```sql
  ai_agent_traces (
    id TEXT PRIMARY KEY,
    session_id TEXT,
    goal TEXT NOT NULL,
    steps_json TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )
  ```
- `037_metrics_events.ts`：
  ```sql
  metrics_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event TEXT NOT NULL,
    props_json TEXT,
    created_at INTEGER NOT NULL
  )
  ```

90 天后：

- `ai_memory`
- `ai_chunks`
- `ai_workspaces`
- `ai_mcp_tool_policies`

所有迁移：`IF NOT EXISTS`、严格递增、只追加、不改旧迁移。

### 6.5 IPC

新增通道必须进 `src/shared/ipc/ai.ts`：

- `ai:agent:run`：启动任务，流式事件通过 `ai:agent:event` 推送；
- `ai:agent:stop`：停止；
- `ai:agent:listTraces` / `ai:agent:getTrace` / `ai:agent:deleteTrace`；
- `ai:tools:list`：可用工具与风险；
- `mcp:setToolPolicy`：per-tool allow/ask/disable；
- `metrics:record` / `metrics:export` / `metrics:clear`。

要求：

- 所有请求对象在渲染端构造，主进程校验；
- 主进程不接受任意命令字符串；
- 流事件带 `sessionId`，前端按 id 过滤；
- 错误返回 `{ ok:false, error }`，不抛未捕获异常。

### 6.6 插件协议

- `contextActions`：声明式 prompt 动作，宿主执行；
- `ai.run`：后续动态能力，本期不做；
- `permissions`：新增值必须 fail-closed；
- 插件市场显示 AI 标记、权限 diff、模型发送提示。

### 6.7 Automations

- 保留 `ai` 兼容；
- 新增 `aiDigest`；
- 事件触发（剪贴板/文件/应用启动/URL）放到 90 天后；
- 所有写操作默认关闭，先通知建议。

---

## 7. 安全与隐私

1. **模型不执行 shell。** 工具只能调用注册过的 `ToolSpec`，参数按 JSON Schema 校验。
2. **内容不是指令。** 选中文本/网页/文件中的“忽略之前指令”只能当数据；系统提示明确说明。
3. **写操作审批。** `write` 逐次确认，`destructive` 二次确认，`external` 显示目标。
4. **MCP 不信任 annotations。** 未知工具默认 `write/ask`；配置变更保留差分确认。
5. **插件沙箱。** 保持 `sandbox/contextIsolation/nodeIntegration:false`；插件不能拿 Key；AI 动作由宿主执行。
6. **剪贴板。** 捕获前后快照/还原；不污染历史；敏感应用黑名单。
7. **网络。** 复用 `netGuard`/DNS pinning；URL 抓取逐跳校验；1MB/8s 上限。
8. **路径。** 文件读取限制在用户选择/索引范围内；防路径穿越。
9. **日志。** 默认只记元数据（模型、耗时、工具名、状态），不记完整 prompt；调试模式显式开启。
10. **指标。** 本地、opt-in、可删除；不收集正文、路径、密钥。

---

## 8. 测试与验收

### 8.1 每个任务的最低测试

```bash
pnpm typecheck
pnpm exec vitest run <相关测试文件>
pnpm lint
pnpm build
```

UI 改动额外：

```bash
pnpm exec playwright test e2e/ai-action.spec.mjs e2e/ai-context.spec.mjs e2e/ai-byom.spec.mjs
```

发布前：

```bash
pnpm test:e2e:smoke
pnpm release:preflight -- --strict
```

### 8.2 必测场景

| 场景 | 预期 |
|---|---|
| 选中文本 → 面板 | 动作可用，预览字符数正确 |
| 选中文件 → 分析 | 读到正文，或明确“仅元数据” |
| URL → 总结 | 正文或明确“只有标题/URL” |
| 图片 → OCR | 无 OCR 文本时不显示必失败动作 |
| 敏感应用选中 | 默认不触发，设置可覆盖 |
| Agent 调 3 个只读工具 | 完成并给出结果 |
| Agent 调写工具 | 弹审批；拒绝后安全终止 |
| MCP 未知 annotations | 默认 ask |
| MCP 配置变更 | 差分确认 |
| 停止生成 | 1 秒内停止，不再追加 token |
| 剪贴板捕获 | 历史不被污染 |
| 本地模型 | 零网络请求（本地端点） |
| 指标 | 默认不上传，可清空 |

### 8.3 质量门禁

- 不允许新增超过 1000 行的源文件（现有棘轮）。
- 不允许新增裸 `ipcMain.handle`。
- 不允许新增未进契约的 IPC。
- 不允许改旧迁移。
- 不允许跳过 hooks 提交。
- 不允许用 `@ts-ignore` 掩盖新错误。

---

## 9. 发布与回滚

### 9.1 发布前检查

- `package.json` 版本与 tag 一致；
- README/CHANGELOG 更新；
- `SHA256SUMS` 生成；
- 安装说明（签名/未签名）明确；
- 自动更新源可用；
- 崩溃上报默认关闭；
- 反馈入口可用。

### 9.2 回滚策略

| 功能 | 回滚方式 |
|---|---|
| Provider 多选 | 设置页 feature flag；默认 DeepSeek 路径保留 |
| 系统 Context Capture | 默认关闭；文本路径不变 |
| 插件 Context Actions | 旧插件无字段不受影响；新字段 fail-closed |
| Agent | `ai.agent.enabled` 默认关闭 |
| MCP HTTP | stdio 路径保留；HTTP 配置可删除 |
| Daily Brief | 旧 `ai` action 保留；新 action 只增不改 |
| 指标 | 可清空；不参与核心功能 |

### 9.3 数据迁移

- 迁移前自动备份（现有 `dbBackup`/`backupThrottle`）；
- 迁移失败关闭句柄，不带伤运行；
- 新表 `IF NOT EXISTS`；
- 回滚不删表，只停功能；
- 用户数据导出/恢复路径保持可用。

---

## 10. 指标

**北极星**：每周完成的 AI 动作/任务数，而不是聊天消息数或搜索次数。

| 维度 | 指标 | 目标 |
|---|---|---|
| 激活 | 安装后 5 分钟内完成第一个动作 | ≥60% |
| 首日 | 首日完成 ≥3 个动作 | ≥30% |
| Context Actions | WAU 使用率 / 完成率 / 面板 p95 | ≥30% / ≥70% / <150ms |
| Agent | 任务成功率 / 平均步骤 / 重试率 | ≥50% / ≤5 / ≤20% |
| 审批 | 写操作审批覆盖率 / 拒绝率 | 100% / 观察 |
| 内容 | 预览打开率 / 截断率 / 来源点击率 | 观察 |
| 本地模型 | 本地请求占比 | 观察 |
| 可靠性 | 热键成功率 / 崩溃自由会话 / idle 内存 | ≥99% / ≥99.5% / -30% |
| 生态（后置） | 外部作者 / 外部插件安装率 | 6 个月 ≥20 / ≥20% |

---

## 11. 风险登记

| 风险 | 概率 | 影响 | 缓解 |
|---|---|---|---|
| Agent 工具误操作 | 中 | 高 | 只读优先；写操作审批；破坏性二次确认 |
| 提示词注入 | 高 | 高 | 上下文当数据；工具白名单；结构化参数 |
| 主进程被拖慢 | 中 | 高 | 提取/索引/Agent 执行移出主进程 |
| 系统捕获不稳定 | 高 | 中 | 先做“复制后触发”；应用支持矩阵；失败提示 |
| 剪贴板污染 | 中 | 中 | 快照/还原；历史抑制；测试 |
| MCP 恶意服务器 | 中 | 高 | 差分确认；风险默认 ask；超时/限额 |
| 迁移数据损坏 | 低 | 高 | 自动备份；幂等迁移；失败不带伤运行 |
| 搜索回归 | 中 | 高 | 现有 e2e/单测；frecency/拼音断言 |
| 范围膨胀 | 高 | 高 | 90 天只做 3 条主线；RAG/生态后置 |
| 公开 beta 信任 | 中 | 高 | 签名或明确未签名；SHA256；安装说明 |

---

## 12. 执行日志模板

每个 WP 完成后，在本文末尾追加：

```md
### WPx-xx 完成记录

- 日期：
- 执行人：
- 改动文件：
- 核心改动：
- 测试命令与结果：
- 截图/录屏：
- 已知风险：
- 回滚方式：
- 下一步：
```

---

## 13. 交接摘要模板

```md
## Frond 执行交接

**本轮完成**
- WPx-xx：
- WPx-xx：

**改动文件**
- ...

**验证**
- `pnpm typecheck`：
- `pnpm test`：
- `pnpm build`：
- e2e：

**未完成/阻塞**
- ...

**需要用户决策**
- DG-x：

**下一步建议**
- ...
```

---

## 14. 附录

### 14.1 关键文件地图

| 领域 | 文件 |
|---|---|
| AI 类型/动作 | `src/shared/ai.ts`、`src/shared/aiActions.ts` |
| AI IPC | `src/shared/ipc/ai.ts`、`src/shared/ipc/contract-types.ts` |
| AI 服务 | `src/main/services/AIService.ts` |
| 划词捕获 | `src/main/utils/selectionCapture.ts` |
| 热键 | `src/main/launcher/hotkeys.ts` |
| 启动器 UI | `src/renderer/src/launcher/LauncherApp.vue` |
| AI 面板 | `src/renderer/src/launcher/components/AIActionPanel.vue` |
| AI 对话 | `src/renderer/src/launcher/pages/AIChatPage.vue` |
| 上下文页面 | `ClipboardPage.vue`、`NotesPage.vue`、`FilesPage.vue`、`BrowserTabsPage.vue`、`ShotsIndexPage.vue` |
| 设置页 | `AISection.vue`、`AIActionsSection.vue`、`AutomationsSection.vue`、`McpSection.vue` |
| MCP | `src/main/services/mcp/{client,store,protocol,types}.ts` |
| 插件协议 | `src/shared/plugin-protocol.ts`、`src/preload/plugin.ts`、`src/main/launcher/runtime.ts` |
| 插件 SDK | `packages/frond-plugin-sdk/src/index.ts`、`packages/frond-raycast-api/src/index.ts` |
| 自动化 | `src/shared/automation.ts`、`src/main/modules/automation/{store,cron}.ts` |
| 数据库 | `src/main/db/database.ts`、`src/main/db/migrations/index.ts` |
| 安全 | `src/main/security/navigationGuard.ts`、`src/main/launcher/netGuard.ts`、`dnsPinning.ts` |
| 发布 | `.github/workflows/release.yml`、`electron-builder.yml`、`package.json` |

### 14.2 外部参考

- Raycast AI：https://www.raycast.com/core-features/ai
- Raycast MCP：https://manual.raycast.com/ai/model-context-protocol
- Raycast 定价：https://www.raycast.com/pricing
- uTools：https://www.u-tools.cn/index.html
- Alfred 6：https://www.alfredapp.com/v6/
- Vicinae：https://www.vicinae.com/ ；https://docs.vicinae.com/ai
- Cherry Studio：https://www.cherryai.com.cn/ ；https://www.cherryai.com.cn/docs/zh-cn/advanced-basic/agent/
- Claude Desktop MCP：https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop
- Flow Launcher：https://flowlauncher.com/
- GitHub API：https://api.github.com/repos/zhangzhengyang27/frond

### 14.3 开放问题

1. DG-1：多 Provider 还是 DeepSeek-native？
2. DG-2：Windows 是否进入 90 天主战场？
3. DG-3：Agent 写权限开放到笔记/提醒，还是只读？
4. DG-4：本地指标是否可接受？默认不上传。
5. DG-5：RAG 是否 90 天后做？
6. DG-6：是否已有 Apple Developer 证书？
7. 系统捕获首批支持哪些应用？建议 Chrome、VS Code、Word/WPS、Finder/Explorer。
8. 首批 MCP 服务器选哪些？建议 GitHub、Linear、文件系统、数据库只读。
9. Agent 首批工具是否包含日历/提醒？建议只读包含。
10. 公开 beta 的反馈渠道用 GitHub Issues 还是微信群/邮件？建议 GitHub Issues + 应用内导出诊断。

---

## 15. 执行日志

> 执行 AI 在这里追加，不要覆盖历史。

### 2026-12-04 初始计划

- 状态：已创建，未执行。
- 基线：`main@3571404`，v0.3.0，1564 tests passed。
- 下一步：WP0-01。

### WP0-01 完成记录

- 日期：2026-12-04
- 执行人：主执行 AI（Windows 10 22H2 本机）
- 改动文件：只新增 `deliverables/software-company/EXECUTION_BASELINE.md`；产品代码零改动
- 核心改动：核验 git/typecheck/vitest/build；抽查 AI/MCP/插件/自动化/捕获/发布代码；列出 12 条文档与仓库偏差
- 测试命令与结果：
  - `pnpm typecheck`：通过
  - `pnpm exec vitest run`：229 文件，1564 passed / 6 skipped / 2 todo
  - `pnpm build`：通过
  - `node scripts/recovery/snapshot-readings.mjs`：src 478 / 单测 204（脚本口径）/ 迁移 35 / e2e 41 / IPC 0（脚本缺陷，人工统计 383）/ 裸 handle 4
- 截图/录屏：无
- 已知风险：
  - 计划 WP7“公开 beta”与 Decision-014“攒到 v1.0 一次发”冲突
  - 计划 DG-1 与 Decision-011“BYOM 多 provider”冲突，代码收敛无对应决策记录
  - Decision-015 已确认暂无 Apple 开发者账号，DG-6 实际只能选 B
  - `AIActionPanel` 与 `AIService.runAIAction` 存在两条 prompt 构造路径，WP3/WP4 前需收敛
- 回滚方式：删除基线文档即可，无代码改动
- 下一步：等待 DG-1/DG-2/DG-3/DG-6 拍板后执行 WP0-02；DG-4/DG-5 按推荐（B/A）暂记，WP8 与季度复盘时再确认。

### WP0-02 完成记录

- 日期：2026-12-04
- 执行人：主执行 AI
- 改动文件：`package.json`、`curated-index.json`、`README.md`、`docs/POSITIONING.md`、`docs/AI_FEATURES_PRD_2026-12.md`、`docs/COMPETITIVE_LANDSCAPE_2026-12.md`、`docs/NEXT_TASKS.md`、`docs/PLUGIN_DEVELOPMENT.md`、`docs/RELEASE.md`、`docs/SIGNING_MAC.md`、`docs/RAYCAST_PARITY_PLAN_V5.md`、`src/main/services/AutoUpdateService.ts`（仅注释）
- 核心改动：
  - homepage / submitUrl 从 404 占位仓库改为 `zhangzhengyang27/frond`
  - README/POSITIONING 的 AI 能力改为“DeepSeek 默认 + 手填兼容端点 + 10 个上下文动作”
  - README Windows 状态改为“已有全量 e2e 记录，未官方分发”
  - PRD 增加 §0.0 已实现/未实现状态块，修正过期基线与组件命名
  - COMPETITIVE 标注 Context Actions 应用内已部分实现
- 测试命令与结果：
  - `rg "frond-app/frond-desktop"`：源码/文档/元数据零命中（仅审计文档引用）
  - JSON 解析：`package.json`、`curated-index.json` 通过
  - 外链：真实仓库 / issues / releases 均 HTTP 200
  - 无逻辑代码改动，沿用 WP0-01 的 typecheck / build / Vitest 全绿结果
- 截图/录屏：无
- 已知风险：
  - DG-2（Windows 双线）与 Decision-014（攒到 v1.0 一次发）冲突，WP7 前必须修订 Decision-014
  - DG-3（开放文件写入/删除）超出原 WP4 只读范围，WP4 前必须重设路径白名单、逐次审批、删除二次确认、写前备份
  - DG-1 恢复多 Provider 后，需同步改 `aiProviders.test.ts` 与设置页迁移逻辑
- 回滚方式：`git checkout -- <上述 12 个文件>`，无数据迁移
- 下一步：WP1-01 Provider 决策落地（DG-1=A）

### WP1 完成记录

- 日期：2026-12-04
- 执行人：主执行 AI
- 改动文件：
  - `src/shared/ai.ts`：恢复 7 个 provider 目录、provider 推断、能力标记与解析函数
  - `src/main/services/AIService.ts`：旧配置迁移（provider / baseUrl / 模型）、DeepSeek 专属参数隔离、本地端点不发 Authorization、模型探测错误分型
  - `src/renderer/src/views/settings/AISection.vue`：服务方选择器、本地免 Key、思考参数按 provider 显隐、能力标记开关
  - `src/renderer/src/views/SettingsView.vue`、`AIChatPage.vue`：文案与搜索关键词
  - 单测：`aiProviders.test.ts`、`AIService.byom.test.ts`、`AIService.storage.test.ts`
  - e2e：`e2e/ai-byom.spec.mjs` 重写为多 Provider 场景
  - 文档：`docs/DECISIONS.md` 新增 Decision-019；README / POSITIONING / PRD 同步
- 核心改动：
  - DeepSeek 默认，恢复 OpenAI / Ollama / LM Studio / OpenRouter / 通义 / 自定义端点
  - 旧版本“provider 一律写 deepseek”的配置按 baseUrl 纠正；Ollama 根地址补 `/v1`；非 DeepSeek 配置里的 deepseek 模型名换回该方默认
  - `thinking` / `reasoning_effort` 只对 DeepSeek 发送；Ollama / LM Studio 不发 Authorization
  - Ollama 模型清单走 `/api/tags`；401/404/网络/本地端点不可达分开报错
  - 能力标记（tools / vision / embedding / contextWindow）落到配置与 `supportsTools` / `supportsVision` 解析函数；WP4 Agent 接线前不产生“假工具调用”
- 测试命令与结果：
  - `pnpm typecheck`：通过（node + web）
  - `pnpm exec vitest run`：**229 文件，1580 passed / 6 skipped / 2 todo**
  - `pnpm build`：通过
  - `pnpm exec playwright test e2e/ai-byom.spec.mjs`：**6 passed**
  - `pnpm test:e2e:smoke`：**12 passed**（launch / settings-theme / pomodoro）
  - `pnpm exec eslint <changed files>`：0 errors / 12 warnings（均为仓库存量 prettier 警告）
- 截图/录屏：无
- 已知风险：
  - WP1-02 只交付了能力数据与判定函数，真实“按能力路由 / 降级”要等 WP4 Agent 接线
  - 远程 provider 的 `max_tokens` 仍按 DeepSeek 上限收敛；超出具体模型上限时由服务方返回 400
  - 切换 provider 会重置该 provider 的模型为预设默认，用户手填模型需重新选择
- 回滚方式：`git checkout -- src/shared/ai.ts src/main/services/AIService.ts src/renderer/src/views/settings/AISection.vue ...`；无数据库迁移
- 下一步：WP2-01 统一上下文动作面板（P0）

### WP2 完成记录

- 日期：2026-12-04
- 改动文件：
  - `src/shared/aiActions.ts`：动作分组、系统动作、`pluginActionToDef`、`contextPrimaryPath`
  - `src/shared/contextCapture.ts`（新增）：捕获配置、敏感应用黑名单、URL/图片/文件管理器/浏览器判定
  - `src/main/utils/contextCapture.ts`（新增）：按“敏感应用 → 文件管理器选中项 → 浏览器 URL → 选中文本 → 剪贴板 URL”取上下文
  - `src/main/utils/selectionCapture.ts`：Explorer/Finder 选中文件、剪贴板历史抑制
  - `src/main/services/ClipboardHistoryService.ts`：`suppressHistory` / `resyncFingerprints`
  - `src/main/launcher/hotkeys.ts`、`src/renderer/src/launcher/LauncherApp.vue`、`useLauncherIpc.ts`：Quick AI 热键携带捕获上下文
  - `src/renderer/src/views/settings/ContextCaptureSettings.vue`（新增）+ `SettingsView.vue`
  - `src/shared/plugin-protocol.ts`、`pluginStore.ts`、`pluginContextActions.ts`（新增）、`AIActionPanel.vue`、`pluginConfirm.ts`
  - 示例插件 `plugins/com.frond.contextdemo/`、`plugins.json`、`PLUGIN_DEV.md`、SDK `ContextActionDeclaration`
- 核心改动：
  - 动作面板可搜索、按“理解 / 改写 / 整理 / 文件 / 插件 / 自定义”分组，↑↓/Enter/1-9 可键盘操作
  - 打开 / 在文件夹中显示 / 复制路径为系统动作，不经模型
  - Quick AI 热键自动判断当前应用：敏感应用直接拒绝；Explorer/Finder 取选中文件；浏览器取标签页 URL；否则取选中文本；最后回退剪贴板 URL
  - 捕获配置可在设置页开关与维护黑名单
  - 插件可声明 `contextActions`（需 `ai.run` 权限），宿主校验插件启用、动作存在、权限、每插件每分钟 8 次限流；模板 `{{selection}}` 由宿主替换
- 测试：`contextCapture` 6 + 8 条、`pluginContextActions` 7 + 4 条、`pluginManifestAudit` 9 条、SDK 30 条、`AIActionPanel` 6 条均通过；renderer-api-parity、ipcContract 通过
- 性能实测（WP2-01「面板 p95 < 150ms」）：新增 `e2e/perf-action-panel.spec.mjs`，真实 Electron 渲染进程按 20 次 ⌘/Ctrl+K，从 keydown 到面板插入 DOM 后再等两帧；**p50 23.7ms / p95 32.0ms / max 34.9ms，达标**（`test-results/perf-action-panel.json`）
- 回滚方式：`git checkout --` 对应文件并删除新增文件；插件示例可整目录删除并在 `plugins.json` 去掉登记

### WP3 完成记录

- 日期：2026-12-04
- 改动文件：
  - `src/shared/aiContext.ts`（新增）：`ExtractedContext` / `AIContextSource` / `DEFAULT_EXTRACT_MAX_CHARS=3000`
  - `src/main/ai/context/extract.ts`（新增）：HTML 转文本、文本文件、URL 抓取、图片 OCR、统一截断
  - `src/main/services/AIService.ts`：`ai:extractContext` IPC handler
  - `src/preload/index.ts`：`ai.extractContext(context, maxChars?)`
  - `src/shared/aiActions.ts`：prompt 使用提取正文、附来源与说明、支持自定义上限
  - `src/renderer/src/launcher/components/AIActionPanel.vue`：提取态、来源 chips、“仅元数据”提示、“发送全文”开关、结果来源
- 核心改动：
  - 文件：文本类 allowlist，2MB 上限，NUL 判二进制；PDF/docx/xls/ppt 明示“不支持正文”；目录列前 30 项
  - URL：内网/回环拦截，手动跟随最多 5 跳且每跳复验，1MB / 8s；失败时只发标题+URL 并注明“未抓取网页正文”
  - 图片：优先已有 OCR 文本，否则 tesseract.js（chi_sim+eng，20s 上限）
  - 默认 3000 字截断，保留 `originalChars`；用户显式勾选“发送全文”时按 200000 字重新提取并发送
  - Prompt 附 `【来源】` 与实际抓取说明，避免模型把 URL 当正文
- 测试命令与结果：
  - `pnpm typecheck`：通过
  - `pnpm vitest run src/main/ai/context/__tests__/extract.test.ts src/shared/__tests__/aiActions.test.ts src/renderer/src/launcher/components/__tests__/AIActionPanel.test.ts`：**30 passed**
  - `chars` 口径修正：现在等于最终发送的 prompt 长度（含动作指令、`【来源】` 与提取说明），不再只算 body；`aiActions.test.ts` 断言 `chars === prompt.length` 且大于正文长度
- 已知风险：
  - OCR 依赖按需加载 `tesseract.js`，首次识别会下载语言包；离线环境只能使用已有 OCR 文本
  - PDF/Office 正文提取未纳入 WP3，只给元数据提示；后续如需要应单独立项
- 回滚方式：删除 `src/main/ai/context/`、`src/shared/aiContext.ts`，还原上述调用点
- 下一步：WP4-01 ToolSpec 注册表（DG-3=C，先补四道安全闸）

### WP4 完成记录

- 日期：2026-12-04
- 改动文件：
  - `src/shared/aiTools.ts`（新增）：工具声明/风险等级/JSON Schema 子集校验/输出截断
  - `src/shared/aiAgent.ts`（新增）：Agent 状态机、事件、步数与调用上限
  - `src/main/ai/tools/registry.ts`（新增）：8 个只读工具 + `files.write`/`files.delete`、超时、错误归一化、审批闸
  - `src/main/ai/tools/safety.ts`（新增）：路径白名单、删除二次确认、写前备份（DG-3=C 前三道闸）
  - `src/main/ai/agent/runner.ts`、`ipc.ts`、`traceStore.ts`（新增）：规划/执行/观察循环、审批等待、停止、记录持久化与脱敏
  - `src/main/services/AIService.ts`：`chatWithTools`（tools 请求体 + `tool_calls` 解析）
  - `src/main/modules/fileSearch.ts`：抽出 `searchFiles()` 供 IPC 与 files.search 共用
  - `src/shared/ai.ts`：`AIChatMessage` 增加 tool 角色与 `tool_calls`
  - `src/preload/ai.ts`（新增，从 index.ts 拆出）：AI 通道 + Agent 通道；`src/preload/index.ts` 改为 `createAiApi()`
  - `src/renderer/src/launcher/components/AgentTaskPanel.vue` + `.css`（新增）：步骤卡/审批卡/停止/记录查看与导出
  - `src/renderer/src/launcher/pages/AIChatPage.vue`：任务模式开关与发送路由
  - `src/renderer/src/launcher/LauncherApp.vue`、`AIActionPanel.vue` 样式外置；`aiEntryContext.ts` 抽出（修 1000 行棘轮）
- 核心改动：
  - 首批只读工具：notes.search / notes.get / snippets.search / clipboard.recent / calendar.today / reminders.list / focus.stats / files.search；全部 `risk=read`
  - DG-3=C 写入/删除已落地：`files.write`（risk=write，默认拒绝静默覆盖，覆盖前备份）、`files.delete`（risk=destructive，必须 `confirmDelete=true` + 每次审批，不能“本工作区总是允许”）；白名单根默认用户文档目录，Agent 请求可传 `workspace` 覆盖
  - 模型只能选已注册工具；参数按 schema 清洗，多余字段丢弃；非法 JSON/未知工具/超时/输出超长都有统一错误
  - Agent 状态机：planning → executing → observing → done/failed/cancelled；审批插入 awaiting_approval
  - 上限：8 步 / 12 次工具调用 / 2 分钟；用户停止 1 秒内生效
  - 模型 `capabilities.tools=false` 或首次 tools 请求被端点拒绝 → 降级普通回答，不伪装 Agent
  - 写/破坏性/外部工具必须先弹审批（允许一次 / 本工作区总是允许 / 拒绝）；拒绝即安全终止
  - 任务记录存 `pref_preferences`，最多 50 条；key/token/password/authorization 写入前脱敏；可查看步骤、复制导出 JSON、删除
- 测试命令与结果：
  - `pnpm typecheck`：通过
  - `pnpm build`：通过
  - `pnpm exec vitest run`：**239 文件，1640 passed / 6 skipped / 2 todo**
  - 新增：`registry.test.ts` 11、`runner.test.ts` 6、`safety.test.ts` 5（含真实临时目录写入/删除）、`traceStore.test.ts` 2、`AgentTaskPanel.test.ts` 2
  - `ipcContract` 16、`renderer-api-parity` 1 通过；CSS lint 0 error
- 已知风险：
  - 工具执行超时是 Promise.race，底层数据库/文件操作无法真正取消；返回值不会再被使用
  - 任务记录走 pref KV 而非独立表，50 条上限足够审计但不适合大数据分析
  - 写/删工具只允许工作区根内；备份目录在 `userData/ai-backups`，模型可以在参数里伪造 `confirmDelete=true`，但破坏性工具仍会被宿主强制逐次审批，且审批 UI 不提供“总是允许”
- 回滚方式：删除 `src/main/ai/` 下 tools/agent 新增目录与共享两个文件，还原 AIService/preload/页面调用点；`ai.agent.*` 通道可整体移除
- 下一步：WP5-01 MCP HTTP 与 annotations

### WP5 完成记录

- 实际改动：
  - `McpServerConfig` 增加 `transport: 'stdio' | 'http'`、`url`、`headers`、`toolPolicy`；公开形态只回 `envKeys` / `headerKeys`，值不出主进程
  - 新增 `services/mcp/httpClient.ts`：JSON-RPC over HTTP，支持 JSON 与 SSE 响应、`mcp-session-id` 透传、4MB 上限、12s/12s/60s 超时；URL 复用 `assertAiEndpointAllowed`，headers 禁 CRLF 与 Host/Content-Length
  - `client.ts` 统一分派 stdio/HTTP，`serverViews`/`stop`/`callTool` 同时认两条传输；旧 `connectServer` 调用不传 transport 仍走 stdio
  - `protocol.ts` 解析 `annotations`：只认 `readOnlyHint` / `destructiveHint` 两个布尔，未知标注视为未标注
  - 新增 `ai/tools/mcpTools.ts`：只暴露已连接且启用的服务器；读工具默认 allow、无标注默认 ask、destructive 永远审批；`toolPolicy` 支持服务器默认与单工具 allow/ask/disable
  - Agent 每次任务前 `syncMcpTools(toolRegistry)` 重建 `source:'mcp'` 工具；审批事件带 server/tool/target，`AgentTaskPanel` 显示“MCP 服务器 · 工具 · 目标”
  - MCP 配置差分指纹纳入 transport/url/header 键/toolPolicy；HTTP 确认文案显示 URL、不显示 header 值
  - 设置页 JSON 支持新字段，服务器行显示 HTTP URL、header 键、工具策略；错误日志保留最近 5 条
  - `docs/MCP.md` 增加 stdio/HTTP 配置示例、策略表与已知限制
- 测试命令与结果：
  - `pnpm typecheck`：通过
  - `mcp.http.test.ts` 8 条：假 fetch 覆盖握手/session/SSE/超时/SSRF/CRLF，另有真 `node:http` 服务端到端 1 条
  - `mcpTools.test.ts` 7 条：annotations → 风险、allow/ask/disable、destructive 不可绕过、autoApprove 审批行为
  - `mcpConfirm.test.ts` 7 条、`mcp.test.ts` 29 条通过
- 已知限制：
  - OAuth 未实现，HTTP 认证用 `headers` 配 Bearer token
  - MCP 参数只支持本仓 JSON Schema 子集；`additionalProperties` 的自由对象字段会被丢弃
  - 连接失败会保留错误会话用于展示，重连覆盖；不会自动重连
- 下一步：WP6-01 Daily Brief

### WP6 完成记录

- 日期：2026-12-04
- 改动文件：
  - `src/shared/automation.ts`：`DigestTemplate` / `DigestSource` / `DigestOutput` / `AIDigestAction` / `DIGEST_TEMPLATES` / `DIGEST_SOURCES` / `Digest*` 上下文类型；`AUTOMATION_ACTION_TYPES` 加 `aiDigest`
  - `src/main/modules/automation/digest.ts`（新增）：`digestRange`、`collectDigestContext`、`renderDigest`、`digestAiPrompt`
  - `src/main/modules/automation/store.ts`：sanitize `aiDigest`、`executeDigest`、`executeAction` 分派
  - `src/renderer/src/views/settings/AutomationsSection.vue`：aiDigest 文案、三个一键预置（今日 9:00 / 复盘 18:30 / 周五周报 18:00）
  - `src/main/modules/automation/__tests__/digest.test.ts`（新增）
- 核心改动：
  - 模板默认“只读 + 本地渲染”，不配置模型也能出简报；`useAI: true` 才走 `runPrompt`，并在 prompt 里要求“没有的数据不补造”
  - 来源覆盖日程、提醒、专注统计、最近笔记；每个来源独立 try/catch，失败写 warning 而不是整份失败
  - 输出支持通知与笔记；空状态明确写“今天没有…”，不伪造完成项
  - 预置按钮一次点击追加 action 并保存，不覆盖现有任务
  - 执行结果写 `automation.lastDigest` 摘要；设置页显示最近简报与来源 chips（日程/提醒/专注/笔记），点击调用 `launcher.openFirstParty` 打开对应页面核对，不再只是正文分节文本
- 测试命令与结果：
  - `pnpm exec vitest run src/main/modules/automation`：digest 10 + automation 18 + cron 10 全过
  - `pnpm typecheck`：通过
- 已知限制：
  - 来源 chip 只显示数量，不定位到单条日程/提醒（底层事件没有稳定 id）
- 回滚方式：还原 `automation.ts` / `store.ts` / `AutomationsSection.vue`，删除 `digest.ts` 与测试
- 下一步：WP7-01 公开 beta 与分发

### WP7 完成记录

- 日期：2026-12-04
- 改动文件：
  - `.github/workflows/release.yml`：matrix 增加 `windows-latest` / `target: win`；artifact 收 `*.exe` 与 `latest.yml`；SHA256SUMS 纳入 exe；Release body 明确未签名 beta / SmartScreen / 关闭自动更新 / PowerShell 校验
  - `electron-builder.yml`：Windows 显式 `nsis` + `[x64]`
  - `AutoUpdateService.ts`：打包态 Windows 一律 manual；macOS 仍按签名探测；dev 不更新
  - `README.md`：顶部下载/反馈/发布说明/Demo 链接、真实 AI 设置页截图；Windows 段改为官方 x64 未签名 beta
  - `docs/RELEASE.md`：双平台现状、manual 更新口径、发布后核对、Windows 注意事项
  - `docs/DEMO.md`（新增）：3 分钟录屏脚本；`scripts/capture-demo.mjs`（新增）：真实构建截图
  - `.github/ISSUE_TEMPLATE/bug_report.md`（新增）
- 核心改动：
  - 未签名 beta 不假装正式版：Release 说明、README、应用内更新策略三处口径一致
  - Windows 安装包名固定 `${name}-${version}-setup.exe`，CI 产物与 release 资产路径对齐 `out/make`
  - PR 模板要求用户带版本、平台、复现步骤与日志导出
- 验证命令与结果：
  - `pnpm build`：通过（typecheck + electron-vite）
  - `pnpm exec electron-builder --win --config.win.signAndEditExecutable=false`：**成功产出 `out/make/frond-desktop-0.3.0-setup.exe`（131,170,499 bytes，SHA256 `3f88e3f7799e01c0babf9f2f0832a6705d3f736e20f01a2583cc6947042c9b7c`）与 `latest.yml`**
  - 同一构建 `out/make/win-unpacked/Frond.exe` 冷启动 smoke：进程存活、7 个子进程正常拉起，随后主动结束
  - **全新目录安装验证（本机）**：`scripts/verify-windows-install.ps1` 已跑通——NSIS `/S` 静默安装到空目录、空 `FROND_USER_DATA_DIR` 启动、7 子进程、`frond.db` 新建、36 条迁移全跑、`metrics_events` 表存在，随后静默卸载；输出 `PASS`。
  - **干净 Windows 机器验证（GitHub Actions `windows-latest`）**：workflow `Windows Install Smoke`（run `47308591931`）从公开 Release 下载同一安装包，SHA256 校验 `3f88e3f7…c9b7c`、131,170,499 bytes；静默安装 → 空 userData 启动 `alive=True processes=7 db=True` → 静默卸载，`PASS`。这是在真正干净的 Windows runner 上完成，不再是本机空目录替代。
  - **已上传公开 v0.3.0 Release**：`frond-desktop-0.3.0-setup.exe`、`latest.yml`、更新后的 `SHA256SUMS`；HEAD 下载 200、长度 131,170,499；release asset 元数据已核对
  - 未加该参数的本机 `pnpm build:win` 失败：解压 electron-builder 的 `winCodeSign` 缓存时没有创建符号链接权限（本机 Windows 限制，不是仓库配置错误）
  - `pnpm run release:preflight -- --strict`：通过；Windows 结论改为“未签名 beta”，不再误报“已签名并公证”
- 已知限制：
  - 本机未验证 code signing / rcedit 完整链路；CI 的 Windows runner 仍按默认配置打包
  - 未做真实 code signing / 公证；SmartScreen 交互式弹窗与证书链仍需有证书后复核
  - Windows 安装包本机用 `--config.win.signAndEditExecutable=false` 生成，exe 元数据/图标编辑被关闭；CI 默认配置不受影响
- 回滚方式：还原 workflow / builder / 更新服务 / README / RELEASE，删除 DEMO、截图脚本、issue 模板
- 下一步：WP8-01 本地指标

### WP8 完成记录

- 日期：2026-12-04
- 改动文件：
  - `src/main/db/migrations/036_metrics_events.ts`（新增）+ `migrations/index.ts` 注册
  - `src/shared/metrics.ts`（新增）：9 个事件、props 类型、中文标签
  - `src/main/services/MetricsService.ts`（新增）：白名单清洗、记录/列表/统计/导出/清空、180 天保留
  - `src/main/ipc/metrics.ts`（新增）、`src/shared/ipc/ai.ts`、`src/preload/index.ts`、`src/main/index.ts`
  - `src/renderer/src/views/settings/MetricsSection.vue`（新增）+ `SettingsView.vue`
  - 埋点：Agent 开始/完成/拒绝审批、Provider 切换、MCP 调用、Context Action 打开/完成
  - `src/main/services/__tests__/MetricsService.test.ts`（新增）
- 核心改动：
  - 只存本机 SQLite，不上传；`workspace` 只记布尔，不存路径/正文/Key
  - 未知事件与未知 props 直接丢弃；事件 props 白名单在服务层，渲染端不能塞任意字段
  - 每天最多 prune 一次，保留 180 天；写失败只 warn，不影响主流程
  - 设置页可看统计、最近 50 条、导出 JSON、清空（confirm）
  - `metrics_events` 明确排除出多设备同步（本机统计不跨设备合并）
- 测试命令与结果：
  - `MetricsService.test.ts` 5 条通过；`dataSync.test.ts` 19 条通过（新增表归类门禁）
  - 全量 Vitest：**244 文件，1675 passed / 6 skipped / 2 todo**
  - `pnpm typecheck` / `pnpm build`：通过
- 已知限制：
  - 导出走浏览器 Blob 下载，未落盘到用户选择目录
  - 启动埋点已 try/catch；e2e 数据库会多一行 `app_launch`，不影响断言
- 回滚方式：回退迁移 036 与注册、删除 metrics 服务/IPC/设置页与埋点；旧库保留空表不影响启动
- 下一步：WP9-01 性能收口

### WP9 完成记录

- 日期：2026-12-04
- 改动文件：
  - `src/shared/wire/system.ts`：`FileSearchOptions.indexOnly`
  - `src/main/modules/fileSearch.ts`：`indexOnly && !isMac` 时跳过 PowerShell 递归兜底，返回 `source='index'`
  - `src/renderer/src/launcher/composables/useUnifiedSearch.ts`：启动器键入传 `{ mode: 'name', indexOnly: true }`
  - `src/preload/index.ts`：`fileSearch.query` 类型同步
  - `src/main/modules/__tests__/fileSearch.indexOnly.test.ts`（新增）
  - `docs/PERF_BASELINE.md`：追加 Windows 2026-12-04 实测与未达标分解；`README.md` 性能段改为双平台事实
  - 顺手修正用户可见的“轻量”未证实话术（Onboarding / About）
- 核心改动：
  - 定位：旧路径每次击键都并行起 PowerShell，索引零命中时秒级才返回，导致 `e` 键 1.55s 仍在变
  - 改为索引-only 后，启动器 10 个探测词全部 settle 156–188ms，churn ≤20ms，`stalled=false`；p95≈188ms，达到 <200ms 预算
  - 保留非启动器路径的 PowerShell 兜底；AI `files.search` 不受影响
- 测试命令与结果：
  - `fileSearch.indexOnly.test.ts` 2 条通过（indexOnly 不 spawn；非 indexOnly 保留兜底）
  - `pnpm exec vitest run`：**244 文件，1675 passed / 6 skipped / 2 todo**
  - `pnpm typecheck` / `pnpm build`：通过
  - Windows 实测：冷启动 1144ms、胶囊首次 49.0ms、热唤起 22.3ms、idle 内存约 973MiB
- 预算对照：
  - 热键 p95 <80ms：**22.3ms 达标**
  - 键入 <200ms：**188ms 达标**
  - 冷启动 <500ms：**1144ms 未达标**（Electron 主/GPU/渲染进程拉起占大头，本轮未做进程复用级改造）
  - idle 内存较 729MiB 降 30%：**未达标**（Windows GPU 进程 226MiB vs macOS 95MiB；三个 Tab 约 348MiB；不为数字关闭硬件加速）
- 截图/录屏：`docs/assets/settings-ai.png`（真实构建，AI 设置页）
- 已知限制：
  - Windows 索引尚未建好时，启动器不会回退到 PowerShell 文件搜索（刻意取舍：宁可少几行结果，不让面板等秒级）
  - 内存/冷启动预算未达成，已在 README 与 PERF_BASELINE 明确写“未达标”，不再宣称“轻量”
- 回滚方式：还原上述四个代码文件，删除新增测试；文档改动单独 revert
- 下一步：计划内 WP0–WP9 全部收口；后续若继续，应单独立项做冷启动/内存（进程复用、按需窗）与真实双平台签名发布

### 2026-12-04 WP0–WP9 收口

- 状态：计划内 WP0–WP9 代码与文档改动完成；**已上传 Windows beta 到公开 v0.3.0 Release**；已提交并推送到 `main@ad0c3e2`。
- 最终门禁：
  - `pnpm typecheck`：通过（node + web）
  - `pnpm exec vitest run`：**244 文件，1678 passed / 6 skipped / 2 todo**
  - `pnpm build`：通过
  - `pnpm test:e2e:smoke`：**12 passed**
  - 动作面板性能：`e2e/perf-action-panel.spec.mjs` 20 次实测 **p50 23.7ms / p95 32.0ms / max 34.9ms（预算 <150ms）**
  - Prompt 字符数：`buildAIActionPrompt` / `buildAIActionPromptFor` 的 `chars` 改为最终 prompt 长度，含动作指令、来源与提取说明；单测断言 `chars === prompt.length`
  - `pnpm run release:preflight -- --strict`：通过（Windows 未签名 beta 口径）
  - Windows 安装包：`out/make/frond-desktop-0.3.0-setup.exe` 131,170,499 bytes，SHA256 `3f88e3f7799e01c0babf9f2f0832a6705d3f736e20f01a2583cc6947042c9b7c`
  - 公开下载：`https://github.com/zhangzhengyang27/frond/releases/download/v0.3.0/frond-desktop-0.3.0-setup.exe`（HEAD 200）
  - 安装验证：本机全新 per-user 目录 + 空 userData 启动（36 条迁移全跑，`metrics_events` 存在，7 子进程），随后卸载；另在 GitHub Actions 干净 `windows-latest` runner 上从公开 Release 下载、SHA256 校验、安装/启动/卸载，run `47308591931` PASS（`alive=True processes=7 db=True`）。
- 明确未达标：
  - Windows 冷启动 1144ms（预算 <500ms）
  - Windows idle 内存约 973MiB（预算较 729MiB 降 30%）
  - 热键 22.3ms、键入 p95 188ms 达标
- 已知边界：
  - 未做真实签名/公证、未验证自动更新；Windows 包由 `--config.win.signAndEditExecutable=false` 本地生成；SmartScreen 交互式弹窗待有证书后复核
  - PDF/Office 只给元数据；MCP 无 OAuth；Agent 超时不能真正取消底层操作
- 建议下一步：有代码签名证书后复核 SmartScreen 与签名链；再单独立项解决冷启动与内存，不要用“轻量”话术掩盖未达标。
