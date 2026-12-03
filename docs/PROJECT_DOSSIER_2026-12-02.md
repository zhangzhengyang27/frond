# Frond 项目认知档案 · 2026-12-02

> 勘察基线：`main@76fb0ea`（2026-10-14），版本 v0.3.0，工作区干净。
> 权威读数来自 `node scripts/recovery/snapshot-readings.mjs`（2026-12-02 执行）：
> src 源文件 **417** / 单测文件 **194** / 迁移 **34** / 重建件 **23** / e2e spec **40** / IPC 契约通道 **378** / 主进程裸 `ipcMain.handle` **4**。
> 证据等级：**事实**＝代码或命令可直接验证；**文档声称**＝文档写明但未在代码中逐行核实；**推测**＝有间接依据，置信度单独标注。
>
> **2026-12-03 增量**：本档案定格在 12-02。此后 C3 巨型文件全部收口、N4/N5 e2e 修好、
> N8/N9 复核（一条早已完成、一条在别处新修）、Windows 真机基线拿到。测试数、覆盖率、
> 巨型文件行数、通道数等数字已变，**以文末「附录 B」为准**；正文保留为 12-02 的历史切片。

---

## 1. 一页速览

| 项 | 结论 |
| --- | --- |
| 项目定位 | 本地优先的 macOS 桌面工具集：Alt+Space 胶囊启动器 + 插件系统 + 番茄钟 + 代码片段 + 剪贴板历史，对标 Raycast，MIT 开源 |
| 技术栈 | Electron 38 / Vue 3.5 / TypeScript 5.9 / electron-vite 4 / Pinia 2 / better-sqlite3 13 / Tailwind 4；Vitest 4 + Playwright 1.63 |
| 架构风格 | 四层分离（main / preload / renderer / shared）+ 插件 BrowserView 沙箱 + 文件索引 utilityProcess 隔离 + SQLite 单机真理源 |
| 代码规模 | `src` 约 610 个 `.ts/.vue/.mjs` 文件、约 10.4 万行（含测试）；21 个内置插件；3 个 workspace 包 |
| 成熟度评分 | **3.7 / 5**（工程门禁 5，架构 4.5，安全 5，测试 3.8；文档可信度 2.5，发布分发 2.5） |
| 最大风险 | 文档真相与代码脱节：4 份关键文档已过期，后续判断会被旧结论误导 |
| B 线下一步 | **B2 已接线（默认关闭）**；**B1 已完成两刀**（⌘⇧Space → 动作选择解释/翻译/总结/改写，热键可配置）；下一步 B3 链接预览 / B6 无障碍 |
| C 线最该修 | **文档真相修复 + 死代码清理**（S–M），其次拆 `LauncherApp.vue` 巨型组件（M） |
| 当前阶段 | v0.3.0 已发布，距最后提交约 7 周；v0.4 未定义，v1.0 门槛为反馈闭环、崩溃上报、签名公证 |

**一句话判断**：代码底子明显好于文档呈现出来的样子——门禁强、债务标记极少（TODO 5 / `@ts-ignore` 3 / `any` 9）；真正的短板不在功能数量，而在「文档失真」「巨型组件」「半成品未接线」三处。

---

## 2. 目录结构树

```text
frond/
├── src/
│   ├── main/                    # 主进程
│   │   ├── index.ts             # 生命周期、单实例锁、userData 钉径、服务装配
│   │   ├── ipc/                 # 20+ 个 IPC 注册文件 + typedIpc.ts（类型化注册器）
│   │   ├── services/            # AI / MCP / 剪贴板 / 日历 / 崩溃 / 更新 / 通知 / 日志
│   │   ├── modules/             # 番茄钟 / 文件索引 / 文件搜索 / 护盾 / 系统命令 / 脚本命令
│   │   ├── launcher/            # 胶囊窗、插件运行时、市场、自动更新、WebDAV 同步
│   │   ├── db/                  # SQLite 连接、34 个迁移、17 个 Repository
│   │   ├── security/            # 导航守卫、权限守卫
│   │   ├── fileIndex/           # utilityProcess 文件索引客户端 + worker
│   │   └── utils/               # 平台差异、前台上下文（screenAwareness）
│   ├── preload/                 # contextBridge 白名单：index.ts（应用 API）/ plugin.ts（插件 API）
│   ├── renderer/                # Vue 3 三入口
│   │   ├── index.html           # 主窗口
│   │   ├── launcher.html        # 胶囊启动器
│   │   ├── shield.html          # 专注护盾
│   │   └── src/
│   │       ├── launcher/        # LauncherApp.vue（992 行，原 2228）+ 25 个内联页
│   │       ├── views/           # 主窗模块页（设置、片段、番茄钟…）
│   │       ├── commands/        # 多类命令 provider（应用/内置/第一方/MCP/系统）
│   │       └── stores/          # Pinia
│   └── shared/                  # 命令注册表、IPC 契约（1341 行）、插件协议（878 行）、模糊引擎
├── plugins/                     # 21 个内置插件（纯 HTML/JS，零构建）
├── packages/                    # frond-plugin-cli / frond-plugin-sdk / frond-raycast-api
├── e2e/                         # 40 个 Playwright spec
├── docs/                        # 30+ 篇活文档 + archive/
├── scripts/                     # 发布自检、权威读数、插件打包、lint ratchet
├── electron-builder.yml         # mac dmg/zip、hardenedRuntime、notarize、publish
└── .github/workflows/           # ci.yml / perf.yml / release.yml
```

---

## 3. 架构分层图

```mermaid
flowchart TB
  subgraph R["Renderer · Vue 3"]
    MW["主窗口 index.html"]
    LW["胶囊 launcher.html"]
    SW["护盾 shield.html"]
  end

  subgraph P["Preload · contextBridge 白名单"]
    PA["应用 API · preload/index.ts"]
    PP["插件 API · preload/plugin.ts"]
  end

  subgraph M["Main · Electron 38"]
    IDX["index.ts 生命周期与装配"]
    IPC["ipc/ · typedHandle 378 通道"]
    SVC["services/ · AI / MCP / 剪贴板 / 日历 / 崩溃 / 更新"]
    MOD["modules/ · 番茄钟 / 系统命令 / 护盾 / 脚本"]
    LAU["launcher/ · 胶囊窗 / 插件运行时 / 市场 / 同步"]
    SEC["security/ · 导航守卫 / 权限守卫"]
    DB[("frond.db · SQLite WAL · 34 迁移")]
    FIDB[("file-index.db · FTS5 + trigram")]
  end

  subgraph PL["插件沙箱"]
    BV["BrowserView · sandbox + contextIsolation"]
  end

  subgraph X["外部依赖"]
    MCP["MCP Server 子进程"]
    WD["WebDAV"]
    LLM["OpenAI 兼容端点"]
    GH["GitHub Releases"]
  end

  MW --> PA
  LW --> PA
  SW --> PA
  PA --> IPC
  PP --> IPC
  IPC --> SVC
  IPC --> MOD
  IPC --> LAU
  LAU --> BV
  BV --> PP
  SVC --> DB
  MOD --> DB
  LAU --> DB
  MOD --> FIDB
  SVC --> MCP
  SVC --> LLM
  LAU --> WD
  SVC --> GH
  SEC -.守卫.-> IPC
```

**说明**：主进程是唯一能触碰文件系统、SQLite、系统 API 的层；渲染层与插件都只能经 preload 白名单走 `typedHandle`。插件运行在独立 `BrowserView`，`sandbox: true`、`contextIsolation: true`、`nodeIntegration` 关闭、`window.open` 一律 deny、`will-navigate` 走白名单（`src/main/launcher/runtime.ts:532-575`）。文件索引通过 `utilityProcess.fork` 独立进程运行，主进程零索引 SQL（`src/main/fileIndex/client.ts:5-8`）。安全边界是这套架构最硬的部分。

---

## 4. 核心业务链路

```mermaid
sequenceDiagram
  participant U as 用户
  participant HK as hotkeys.ts
  participant W as launcher/window.ts
  participant R as LauncherApp.vue
  participant CS as useCommandSources
  participant S as search.ts / fuzzyEngine
  participant CR as commandRunner
  participant IPC as typedHandle
  participant DB as SQLite

  U->>HK: Alt+Space
  HK->>W: showLauncherWindow()
  W->>R: 显示胶囊 + 聚焦输入（热唤 3.8ms）
  U->>R: 输入关键词
  R->>CS: 聚合多类 provider + 别名 + 搜索历史
  CS->>S: 合并候选 · 拼音/首字母 · 容错模糊 · frecency 加权
  S-->>R: 统一排序结果
  U->>R: 回车 / ⌘K 打开动作面板
  R->>CR: dispatch(action)
  CR->>IPC: 模块 / 内联页 / 插件 / 脚本 / 系统命令
  IPC->>DB: 业务读写 + usage_records
  IPC-->>R: 结果 / 关闭胶囊
```

**关键节点**：
- 命令源已收敛到 `shared/commandRegistry.ts`，胶囊与主窗 ⌘K 共用 `useCommandSources()`（`src/shared/commands.ts:1-20` 的注释记录了这个演进）。
- 搜索链为「多路 provider → 合并 → 拼音/模糊打分 → frecency 统一排序」；frecency 已在 2026-10-07 全局化到文件/剪贴板/片段/插件命中。
- 动作分发统一走 `commandRunner`，插件动作仍回到主进程 `launcher/ipc.ts` 的 `plugapi:*` 通道。
- 数据落点：业务表在 `frond.db`；文件索引在独立 `file-index.db`；使用记录 `usage_records` 有 4000 行护栏。

---

## 5. 成熟度评估

| 维度 | 评分 | 现状 | 证据 | 改进建议 |
| --- | --- | --- | --- | --- |
| 架构分层 | 4.5 | 四层边界清晰，IPC 有类型化契约与静态守卫 | `src/main/ipc/typedIpc.ts:22-53`；`src/shared/ipc-contract.ts`；`src/main/__tests__/ipcContract.test.ts` | 收口截图模块 4 处裸 handle；契约按域拆文件 |
| 工程门禁 | 5.0 | 双 typecheck、ESLint（type-aware）、Stylelint 增量零容忍、三 OS 单测矩阵、build、e2e smoke、perf、release preflight | `.github/workflows/ci.yml`；`package.json:16-39` | 保持；补 coverage 报告 |
| 测试有效性 | 3.8 | 194 个单测文件 / 261 个测试文件、40 个 e2e spec；已有 coverage 基线（Lines 62.74%），但无阈值门禁；CI 仍只跑 3 个 e2e smoke | `package.json` test:coverage；`vitest.config.mts` coverage 段；`ci.yml` e2e-smoke 段 | 关键链路 e2e 进 CI；稳定后再设阈值 |
| 安全与隐私 | 5.0 | 插件沙箱、导航白名单、SSRF 三层守卫、DNS pinning、剪贴板 AES 加密、本地优先无强制遥测 | `launcher/runtime.ts:532-575`；`launcher/netGuard.ts`；`launcher/dnsPinning.ts`；`ClipboardHistoryService.ts` | 保持；新增能力沿用同一守卫 |
| 可维护性 | 3.0 | 债务标记极少，但存在 1200+ 行巨型文件与死代码 | `LauncherApp.vue` 992 行（原 2228）；`SettingsView.vue` 958 行（原 1816）；`Editor.vue` 966（原 1683）；`pomodoro/index.vue` 886（样式外置）；`ipc-contract.ts` 100（6 家族分片） | 先抽搜索编排/动作面板，再拆设置页 |
| 文档可信度 | 2.5 | 文档密度高、ADR 完整，但 4 处关键文档已过期，1 处整段重复 | 见第 6 节 | 文档真相批次 + CI 校验 |
| 性能 | 3.5 | 热唤 3.8ms、键入 154–161ms 优秀；冷启 674ms 可接受；内存 729MiB / 7 进程偏高 | `docs/PERF_BASELINE.md`；`e2e/perf-baseline.spec.mjs` | 进程裁剪、懒加载；保持 perf 基线归档 |
| 发布与分发 | 2.5 | 自动更新与 release 流水线齐全；签名/公证缺证书，产物未签名；Windows/Linux 未真机验证 | `electron-builder.yml:71-98`；`docs/SIGNING_MAC.md`；D2 决策 | 申请证书或明确 v1.0 前不签名 |
| 生态与扩展 | 3.0 | 21 个内置插件、CLI/SDK/Raycast API 兼容层、semver 自动更新、来源审计；`examples/` 有 3 个标杆示例，真实外部开发者仍为 0 | `plugins/`；`packages/`；`examples/`；`launcher/pluginAutoUpdate.ts` | 用 3 个示例插件做开发者获客，不追数量 |

**综合 3.7 / 5**。这是一个「工程纪律接近商业产品、产品完成度接近 0.9、分发信任链停在 0.5」的项目；2026-12-02 补上 coverage 基线后，测试一项从 3.5 升到 3.8。

---

## 6. 文档与代码偏差

| # | 文档结论 | 文档位置 | 代码实际 | 处置建议 |
| --- | --- | --- | --- | --- |
| 1 | 当前状态仍写「v0.1.0 已发布」；里程碑表写「已打标，待建远端仓库后推送」 | `docs/ROADMAP.md:8`、`:62` | 远端已存在，已发 v0.1.0 / v0.2.0 / v0.2.1 / v0.3.0 四个 tag；HEAD 在 v0.3.0 之后 | 重写「当前状态」与里程碑表，版本口径对齐 v0.3.0 |
| 2 | Decision-012 完整出现两次 | `docs/DECISIONS.md:185`、`:213` | 两段正文逐字相同 | 删除重复段，保留一处 |
| 3 | 录屏表 `rec_recordings` / `rec_markers` / `rec_segments` 标「在用」 | `docs/DB_SCHEMA.md:92-104` | `RecordingRepository` 已无业务调用方；`rec_recordings` 仅出现在同步排除清单（`launcher/dataSync.ts:134`）；录屏功能 2026-10-05 整体移除 | 改为「表在、无读写方，待下线决策」 |
| 4 | HANDOFF 自称「自包含，读完即可继续」 | `HANDOFF.md:3-4` | 最近校订 2026-09-24；10-07/10-08 的 v0.3.0 大批变更（插件自动更新、CLI、Paste-as、日历写、脚本命令、性能基线、崩溃上报）均未回写 | 追加「2026-10 变更补记」，或把 HANDOFF 降级为历史档案并在 docs/README 指向新档案 |
| 5 | 差距分析以 v0.2.1（cb57a22）为代码基线 | `docs/GAP_ANALYSIS_2026-10-07.md:5` | v0.3.0 已落地其中 3.3、3.5 等多项；文档内虽有逐行注记，但执行摘要仍是旧判断 | 在文首加「v0.3.0 复核」状态块，避免读者只看摘要 |
| 6 | 「设置页里没有同一块权限面板」 | `docs/RAYCAST_PARITY_PLAN_V5.md:517` | `SettingsView.vue:874-880` 已有 `<PermissionPanel />`，且从「高级」上移到「通用」 | 标记已闭 |
| 7 | launcher 内 `aria-*` 仅 3 处 | `docs/RAYCAST_PARITY_PLAN_V5.md:648` | `LauncherApp.vue` 现有 7 处 `aria-`；`launcher.html:2` 已有 `lang="zh-CN"` | 更新为「部分改善，role=listbox/option 仍缺」 |
| 8 | 主进程裸 `ipcMain.handle` 8 处 | `HANDOFF.md` 2026-09-24 读数 | 权威读数现为 4 处，集中在 `modules/screenshot.ts:110-121` | 已在收敛；截图 4 处可加豁免注记或迁 `typedHandle` |
| 9 | 文档规模数字（402 源文件 / 122 单测 / 31 迁移 / 428 通道） | `HANDOFF.md:20-23` | 现为 417 / 194 / 34 / 378 | 文档本身已写「别手抄，跑脚本」，做法正确；旧数字保留为历史读数即可 |
| 10 | §8-1 声称 `ScreenshotRepository` 仍在读写已删表，`screenshotHistory` 有 10 个未注册 handler | `docs/DB_SCHEMA.md:223-228` | 两个文件均已不在仓库中（`db/repos/` 与 `ipc/` 目录核对）；该条本身已过期 | 标注为历史记录，避免后人按它去「清理」不存在的文件 |

**已核对一致、无需修改**：README 的「25 个内联页」与 `FIRST_PARTY_PAGE_VALUES` 25 项一致；「21 个内置插件」与 `plugins/` 目录一致；`docs/DB_SCHEMA.md` 的「25 张实体表 + 3 张 FTS5 虚表」数量口径与迁移链一致（**单表状态偏差另见本节第 3 条**）。

---

## 7. B 线差距矩阵（对标 Raycast）

> 外部基线取自 `docs/GAP_ANALYSIS_2026-10-07.md`（Raycast 2.0 GA、扩展 3300+、Cloud Sync、Quick AI、Script Commands 等，2026-10 时点）；Frond 现状为本次代码核对结果。成本口径：S ≤ 2 天，M ≤ 1 周，L > 1 周。

| # | 能力项 | Raycast 基线 | Frond 现状 | 状态 | 成本 | 依赖 C 线 | 优先级 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| B1 | 系统级划词 Quick AI | 选中文本 → 任意 AI 动作 | **已完成（两刀）**：`⌘⇧Space` → 模拟 ⌘C 捕获选中文本（全格式剪贴板快照 + 还原）→ 动作选择面板（解释/翻译/总结/改写）→ AI 页发送；热键进可配置系统（冲突检测、设置页录制/关闭）；失败给系统通知（权限/无选区/不支持） | 已完成 | M | 无（已绕开 C3） | **P1** |
| B2 | 前台上下文接线 | 应用/窗口/选中文本上下文 | **已接线**：`screenAwareness` → `AI:frontmostContext` → AI 页「附带前台上下文」开关（默认关闭、只读应用名+窗口标题）；未授权给「去授权」入口；`AIContextToggle.vue` 独立组件 | 已完成（第一层） | S | 无 | 已完成 |
| B3 | 链接预览 | OG 卡 / favicon / 社交预览 | 仅 quicklink favicon 抓取与缓存（`launcher/favicon.ts`） | 部分 | S–M | 无 | P2 |
| B4 | 命令级 deep link | `raycast://` 直达任意命令并带参 | `frond://` 仅 launcher / settings / plugin 三条（`launcher/frondUrl.ts:8-10`） | 部分 | S–M | 无 | P2 |
| B5 | 脚本命令热键 | Script Commands + 快捷键 | 目录扫描、根搜索、执行、超时、通知均已做；**无 per-script 热键** | 部分 | S | 无 | P2 |
| B6 | 无障碍 | 完整 ARIA / 焦点管理 | `aria-` 7 处、`lang` 已设；结果列表仍是无 role 的 div | 部分 | S | 无 | P1 |
| B7 | 插件分发信任链 | 商店 + 审核 + 评分 + 自动更新 | 静态市场 + 远程 https 索引 + semver 自动更新 + 权限标签 + 来源审计 `audit.jsonl` | 已闭环（自建路线） | — | — | 已闭 |
| B8 | 签名 / 公证 / 自动更新 | 已签名、公证、自动更新 | 自动更新与 release 流水线齐全；`electron-builder.yml` 已配 `notarize` / `hardenedRuntime` / entitlements，**缺 Apple 证书** | 外部阻塞 | S | 无 | **P0**（v1.0 门槛） |
| B9 | AI 一级动作面 | Quick AI / AI Credits | 动作面板「问 AI」、剪贴板 ⌘I「AI 加工」、BYOM 流式、MCP 工具进根搜索 | 基本闭环 | — | — | 已闭（Credits 不做） |
| B10 | 文本扩展 | TextExpander 级：嵌套、修饰符、日期 | `{cursor}`、日期算术、Espanso 导入均已做；缺嵌套与修饰符管道 | 基本闭环 | S | 无 | P3 |
| B11 | 日历写 | 可读写、交互式建改 | 创建 / 修改 / 删除全链路（JXA EventKit） | 已闭 | — | — | 已闭 |
| B12 | Paste-as | 富文本 / RTF / HTML 原样 | 三 flavor 原样回放，AES 加密落盘 | 已闭 | — | — | 已闭 |
| B13 | 云同步 / 账号 | Cloud Sync（Pro）、Teams | WebDAV 加密双向同步 + 三方合并 + 墓碑；无账号体系（定位决定） | 已闭环（WebDAV 路线） | — | — | 已闭 |
| B14 | 主题市场 | 社区主题分发 | 用户主题文件 + 导入 + 胶囊联动；无分发市场 | 未开始 | M | 无 | P3 |
| B15 | Windows 官方包 | macOS / Windows 同构 | 源码可构建，未真机验证，不官方分发 | 决策暂缓 | L | — | 不做 |
| B16 | 多语言 i18n | 多语言 | 2026-10-08 用户拍板取消 | 决策取消 | — | — | 不做 |

**B 线结论**：据 2026-10-07 差距分析估算，功能面已覆盖 Raycast 免费层约七成，且中文搜索、MCP、剪贴板 OCR/二维码是差异化优势。剩余差距集中在两处——**AI 的系统级入口**（B1/B2）与**分发信任链**（B8）。B8 卡在证书，不是代码问题；B2 已于 2026-12-02 接线（默认关闭、AI 页手动开启），下一步是在此基础上做选中文本捕获与系统级触发的 B1。

---

## 8. C 线债务清单

| # | 类别 | 位置 / 证据 | 影响面 | 最小改造方案 | 工作量 | 优先级 |
| --- | --- | --- | --- | --- | --- | --- |
| C1 | 文档失真 | ROADMAP 停在 v0.1.0；DECISIONS-012 重复；DB_SCHEMA 录屏表标「在用」；HANDOFF 停在 09-24 | 后续所有判断都可能引用旧结论 | 一次性修复 4 处 + 在 docs/README 加「文档新鲜度」栏 | S | **P0** |
| C2 | 死代码 / 死表 | `snip_folders` 空转（DB_SCHEMA §8-2）；`geo_cache` 无读写（§8-3）；`screenAwareness` **已接线（B2）**；`rec_` 表无写入方；`ScreenshotRepository` / `screenshotHistory` **已不在仓库中**（§8-1 本身过期） | 阅读成本、误判「能力已存在」 | 表类：先标注「保留/待下线」，不贸然删表；代码类：`screenAwareness` 已接线，不再算死代码 | M | **P1** |
| C3 | 巨型组件 | `LauncherApp.vue` **992**（三刀，原 2228：`ShortcutsPanel`/`useEntryRunner`；第三刀拆 `CapsuleFooter`/`EmptyState`/`ActionPanel`/`ResultsPane` + 键盘/建议/生命周期/主进程接线等 7 个 composable，已出 1000 行棘轮清单）；`SettingsView.vue` 958（原 1816，已拆 5 个分区组件）；`Editor.vue` 966（原 1683：拆出 Header/Toolbar/ContentTabs/SearchBar 4 组件 + Meta/Search/EditorView/TabMenu 4 composable）；`pomodoro/index.vue` 886（原 1598，711 行 CSS 外置 `pomodoro.css`）；`LauncherManagePanel.vue` 984（原 1213，拆 devPlugins/sync/quicklinks 3 个 composable）；`ipc-contract.ts` 100（6 家族分片） | 改动风险高、单测难覆盖、AI 协作易踩上下文 | 三个最大视图均达成 1000 行以内（SettingsView 拆 5 个分区组件，Editor 拆 4 组件 + 4 composable）；下一批 `pomodoro/index.vue` 886（样式外置）；`ipc-contract.ts` 100（6 家族分片） | M | **P1** |
| C4 | 测试门禁 | 2026-12-02 已加 `test:coverage`（v8），基线：**261 文件 / 1609 用例全绿 / Lines 62.74% / Branches 54.11%**；CI 仍只跑 3/40 e2e | 回归靠人肉；重构缺安全网 | e2e 扩展待评估（`capsule-actions`、`market-index` 已被 ci.yml 排除） | M | **P1（部分完成）** |
| C5 | 契约面 | 378 通道 / `ipc-contract.ts` 1341 行 / `preload/index.ts` 980 行 / 4 处裸 handle | 新人理解成本；改通道易漏 | 契约按域拆文件；截图 4 处迁 `typedHandle` 或写豁免 | S–M | P2 |
| C6 | 迁移链 | 34 个迁移只追加、无顺序校验（`migrations/index.ts:4-7` 注释约定）；`frond_meta` 不在迁移链（DB_SCHEMA §8-5）；历史 5 次功能下线留下死表 | 新库与旧库结构漂移 | 加「版本严格递增」断言 + 表清单快照测试 | S | P2 |
| C7 | 原生模块 ABI | Node 20 不能用 better-sqlite3 13（CI 注释实证）；Node/Electron 双 ABI 需两次 rebuild | 新人上手摩擦、CI 配置复杂 | 写入 CONTRIBUTING 的「为什么」+ 提供一键脚本 | S | P2 |
| C8 | 内存 | 729 MiB / 7 进程（PERF_BASELINE） | 低端 Mac 体验、长期驻留成本 | 进程裁剪、非活跃窗口销毁、索引进程懒启动复核 | M | P3 |
| C9 | 单维护者 | 397 commits 单一作者 | bus factor = 1 | 保持 HANDOFF/ADR 更新；关键决策写「为什么不这样做」 | S（持续） | P1 |
| C10 | 跨平台 | Windows/Linux 仅源码可构建 | 决策已接受，但 CI 矩阵在跑 | 维持 CI 单测矩阵；不投入真机 | — | 接受 |
| C11 | 多语言 | 无 i18n | 2026-10-08 拍板取消 | 不做；README/CLI 英文局部覆盖 | — | 不做 |

**C 线结论**：没有「烂到必须停工」的债。真正拖速度的是 C1（文档）与 C3（巨型组件）——前者让每次判断都可能基于错事实，后者让每次改动都要读 2000 行。C2 里最典型的 `screenAwareness`「做了但没交付」已在 B2 接线消除；剩余死表按「先标注、不贸然删」处理。

---

## 9. 双线路线图

> 原则：先修事实与地基，再上功能；每个批次都有可验证的完成标准，不接受「渲染出来了」。

```mermaid
gantt
  title Frond 双线三批（2026-12 → 2027-02）
  dateFormat YYYY-MM-DD
  axisFormat %m/%d
  section 批次1 真相与地基
  文档真相修复 C1            :a1, 2026-12-03, 5d
  死代码清理 C2              :a2, after a1, 5d
  coverage 基线 + e2e 门禁 C4 :a3, after a1, 7d
  section 批次2 功能杠杆
  屏幕上下文接线 B2          :b1, 2026-12-18, 2d
  划词 Quick AI B1           :b2, after b1, 8d
  deep link + 链接预览 B3/B4 :b3, after b1, 6d
  无障碍补全 B6              :b4, after b1, 5d
  section 批次3 结构升级
  LauncherApp 拆分 C3        :c1, 2027-01-15, 12d
  SettingsView 拆分          :c2, after c1, 6d
  内存优化 C8                :c3, after c1, 8d
```

### 批次 1 · 真相与地基（约 2 周）

- **目标**：让文档与代码重新对齐，清掉会误导判断的死代码，建立可量化的测试基线。
- **包含**：C1 文档真相修复、C2 死代码判定与清理、C4 coverage 基线 + 3 条 e2e 进 CI。
- **完成标准**：ROADMAP 版本口径与 tag 一致；DECISIONS 无重复条目；DB_SCHEMA 每张表都能在代码里找到读写方或明确「保留理由」；`pnpm test:coverage` 能产出报告（已达成：Lines 62.74%）；e2e smoke 扩条待评估后执行。

### 批次 2 · 功能杠杆（约 4 周）

- **目标**：把「AI 的系统级入口」从半成品变成可感知能力，同时补齐高性价比的交互缺口。
- **包含**：B2 屏幕上下文接线（**2026-12-02 已完成第一层**）→ B1 划词 Quick AI；B3 链接预览、B4 命令级 deep link；B6 无障碍补全。
- **完成标准**：AI 页能读到前台应用 + 窗口标题，未授权时有「打开系统设置」引导（**B2 已达成**：默认关闭、AI 页手动开启）；选中文本可触发一次 AI 动作并有 e2e 覆盖；`frond://` 可带参直达至少 3 个常用命令；结果列表具备 `role=listbox/option` 与 `aria-selected`。

### 批次 3 · 结构升级（约 6 周）

- **目标**：把改动成本降下来，为 v1.0 之后的迭代提速。
- **包含**：C3 `LauncherApp` 拆分（先抽三个 composable，再拆视图）、`SettingsView` 拆分、C8 内存优化。
- **完成标准**：`LauncherApp.vue` 降到 1200 行以内且搜索/动作/页栈各有单测；设置页按分区拆成独立组件；冷启内存较 729 MiB 下降 ≥15%，perf 基线更新并归档。

---

## 10. 待确认问题

| # | 问题 | 选项 | 推荐 | 影响范围 |
| --- | --- | --- | --- | --- |
| Q1 | 签名 / 公证是否在 v1.0 前解决？ | A 申请 Apple Developer 账号并打通（$99/年）· B 维持未签名，v1.0 不承诺 · C 先做自签 dry-run 验证流程 | **A**：这是 v1.0 门槛里唯一的外部依赖，越早越省事 | 发布信任链、自动更新、用户安装摩擦 |
| Q2 | 云同步是否继续走 WebDAV，不做账号体系？ | A 维持 WebDAV（推荐）· B 立项账号 + 托管同步 · C 暂停同步功能 | **A**：现有实现已闭环，账号体系与「本地优先」定位冲突 | 数据面、后端成本、定位 |
| Q3 | B 线下一批主攻哪个？ | A 系统级划词 AI（B1+B2）· B 链接预览 + deep link（B3+B4）· C 主题市场（B14） | **A**：杠杆最高，B2 已接线，只剩 B1 主体 | 后续 4 周排期 |
| Q4 | C 线重构先动哪里？ | A 先拆 `LauncherApp`（C3）· B 先清死代码（C2）· C 不大动，只修文档 | **B → A**：先清死代码降低噪音，再拆组件；不建议只修文档 | 重构风险与节奏 |
| Q5 | 发布节奏？ | A 每月一个小版本（0.4 / 0.5…）· B 攒到 v1.0 一次发 · C 只修 bug，不发功能版 | **A**：单人项目需要短反馈环，也便于验证自动更新链路 | 版本管理、用户反馈、发布工作量 |

---

## 11. 下一步建议

1. **本周内完成「文档真相」批次**（C1）。
   先修 ROADMAP 当前状态与里程碑、删除 DECISIONS-012 重复段、把 DB_SCHEMA 的录屏表改为「无读写方」、给 HANDOFF 追加 2026-10 变更补记。
   完成标准：四份文档的版本/状态/表状态与代码一致，且 docs/README 能一眼看出每篇文档的「最后核对日期」。

2. **测试安全网已起步**（C4 前半，2026-12-02 完成）。
   已补 `@vitest/coverage-v8` 与 `test:coverage` 脚本；全量 **261 文件 / 1609 用例全绿**；基线 **Lines 62.74% / Branches 54.11%**。顺手修了两处测试环境健壮性问题：`.DS_Store` 被当成插件目录、`process.execPath` 含空格被 sanitize 拒绝。
   完成标准：coverage 报告可复现（已达成）；e2e 扩条待评估候选后执行。

3. **B2 已落地（2026-12-02），下一刀是 B1**。
   `screenAwareness` 已通过 `ai:frontmostContext` 接到 AI 页：默认关闭、手动开启，只读应用名+窗口标题，未授权给「去授权」；`AIContextToggle.vue` 独立组件，`AIChatPage.vue` 保持 952 行。
   下一步：选中文本捕获 + 系统级触发（B1），并补 1 条 e2e 钉住「开关 → 上下文进入 system 前缀」。

---

## 附录：勘察方法与置信度

- **事实来源**：`snapshot-readings.mjs` 权威读数、`git log`/`git tag`、源码逐文件检索、CI/构建配置、`docs/` 活文档。
- **已执行**：`pnpm test:coverage`（2026-12-02，261 个测试文件 / 1609 用例全绿；Lines 62.74% / Branches 54.11% / Functions 57.51% / Statements 61.64%）；`pnpm typecheck:node` 通过。
- **B2 落地后复跑**（2026-12-02 第二批）：262 个测试文件 / 1612 用例全绿；覆盖率 Statements 61.52% / Branches 53.99% / Functions 57.41% / Lines 62.62%（新增 `AIContextToggle.vue` 后略降）；`typecheck:node`、`typecheck:web` 均通过；`AIChatPage.vue` 拆组件后 952 行，低于棘轮 1000 行阈值。
- **B1 第一刀 + C3 第一刀复跑**（2026-12-02 第三批）：262 个测试文件 / 1615 用例全绿（新增 `buildSelectionAsk` 3 条）；`typecheck:node`、`typecheck:web` 通过；新增 `e2e/ai-context.spec.mjs` 已在 build 产物上跑通 1 条；`LauncherApp.vue` 2228 → 2160（抽出 `ShortcutsPanel.vue`）。
- **B1 第二刀 + C3 第二刀复跑**（2026-12-02 第四批）：263 个测试文件 / 1622 用例全绿（新增动作参数 2 条、`useEntryRunner` 4 条、热键冲突 1 条）；`typecheck:node`、`typecheck:web` 通过；build + `ai-context` e2e 通过；`LauncherApp.vue` 2160 → 2137（抽出 `useEntryRunner`）。
- **未执行**：`pnpm dev`、`pnpm build`、`pnpm test:e2e`（e2e 需要 build 产物与 GUI 环境，本轮未触发）。
- **推测项**：内存优化的具体收益（C8）为估算，需实机 profile；B1 的工作量按「复用现有动作面板 + AI 服务」估算，若需系统级全局划词捕获（模拟 ⌘C 或辅助功能 API），成本可能升到 L。
- **复核方式**：任何「全仓零引用」结论均用内置 Grep 复核；文档数字以脚本读数为准，不手抄。

---

## 附录 B：2026-12-03 复核增量（与正文冲突时以本附录为准）

> 起因：换机到 Windows 后重跑全量，顺手把「测试数 / 覆盖率 / 巨型文件」三处旧值复核了一遍。
> 结论里有一条重要更正：正文的 **「263 测试文件 / 1622 用例」不是单测数，是单测 + e2e 混算**。

### B.1 测试口径更正

| 口径 | 数量 | 来源 |
| --- | --- | --- |
| 单测（vitest） | **222 文件 / 1497 通过 + 6 skipped + 2 todo** | 2026-12-03 本机 `pnpm test` |
| e2e（playwright） | **41 spec / 124–126 条用例** | `e2e/*.spec.mjs`，`test(` 调用数 126（含 skip） |
| 正文合计 263 / 1622 | 222 + 41 ≈ 263；1497 + 124 ≈ 1622 | 两套框架数字被加在一起了 |

旧记录 261/1609、262/1612、263/1622 的递增，实际是「单测新增 + e2e spec 新增」一起涨。
**以后引用测试数必须写清框架**，否则会得出「单测比实际多 40 个文件」的错觉。

### B.2 覆盖率基线（平台不同，不可横比）

| 平台 / 日期 | Statements | Branches | Functions | Lines |
| --- | --- | --- | --- | --- |
| macOS 2026-12-02（B2 后，正文值） | 61.52% | 53.99% | 57.41% | 62.62% |
| **Windows 2026-12-03（本机实测）** | **55.61%** | **49.86%** | **51.85%** | **56.65%** |

Windows 更低是**预期**的：文件索引（FSEvents）、截图、日历 JXA 等 macOS 专属路径在 Windows 上
判为未覆盖，且部分用例 `skip`。**不要把 55.61% 当成「覆盖率掉了 7 个点」**；macOS 主基线仍需
在真机复跑一次（见 `NEXT_TASKS` N10）。

### B.3 巨型文件（C3 收口后，均 < `MAX_LINES = 1000`）

| 文件 | 12-02 | 12-03 |
| --- | --- | --- |
| `LauncherApp.vue` | 2137（正文记 2228 为拆分前） | 992 |
| `SettingsView.vue` | 1816 | 958 |
| `snippets/components/Editor.vue` | 1683 | 966 |
| `pomodoro/index.vue` | 1598 | 886（711 行 CSS 外置） |
| `LauncherManagePanel.vue` | 1213 | 984 |
| `shared/ipc-contract.ts` | 1354（正文写 1341） | 100 聚合 + `shared/ipc/*` 六家族分片 |

`ipc-contract.ts` 现在只是聚合出口，**行数不再有意义**；要看通道数请直接读 `shared/ipc/*`。

### B.4 任务账更正（`NEXT_TASKS` 原文有误）

- **N4（ai-action e2e 红）**：真因不是「与 `FROND_SKIP_BUILTIN_PLUGINS=1` 冲突」。查询词「录屏」
  对应的模块 2026-10-05 已整体移除，**任何环境都是 0 结果**。改成「番茄」（命中静态模块行
  `module:pomodoro`）后 2/2 通过。
- **N5（launcher e2e 零覆盖）**：原文件只有一条 `test.skip` 占位。已按 B62 重写为胶囊主链路
  2 条用例（唤起 → 搜索 → 键盘选中 → 回车开沉浸窗 → 历史落库；ESC 收起），Windows 实跑通过。
- **N8（截图 OCR 空文本记 failed）**：**早已修**（2026-09-25，`ScreenshotIndexService` 写
  `done` + 空文本）。但同一段语义在 `ClipboardHistoryService.runOcrJob` 里还留着
  `text ? 'done' : 'failed'`，**本轮修掉**并补 3 条单测钉住三种分支。
- **N9（asarUnpack 漏 node-screenshots）**：**早已修**（`electron-builder.yml` 已含
  `**/node_modules/node-screenshots/**`）。此条作废。

### B.5 跨平台测试脆弱点（Windows 全量跑暴露）

| 位置 | 现象 | 修法 |
| --- | --- | --- |
| `src/main/__tests__/sharedLayering.test.ts` | `path.relative()` 返回 `\`，同一违规被报成新文件 | 结果按 `/` 归一后比对基线 |
| `src/main/launcher/__tests__/market.test.ts` | 符号链接穿越用例 `EPERM` | win32 下用 `junction` 类型 |
| `e2e/global-setup.mjs` | `execFileSync('npm')` 在 Windows `ENOENT`（不能直接执行 .cmd） | 按平台取 `npm.cmd` + `shell: true` |

这三处不修，Windows CI 会红，且第一条会让人误以为「新增了越层引用」。

### B.6 文档漂移（本轮顺手修的）

- `docs/DECISIONS.md`：Decision-012 的「复审结论」整句重复两遍 → 删一行。
- `docs/IA_V2.md`：侧边栏还写着「屏幕录制 ⌘2 / 启动器 ⌘4 / 代码片段（PENDING）」，实际只剩
  `snippets ⌘1`、`pomodoro ⌘3`，`PENDING_MODULES` 已空 → 已改，并注明两组而非三组。
- `docs/SHORTCUTS.md`：仍有「## 屏幕录制」整节与 `services/recording/GlobalShortcutService.ts`
  实现指针（目录已不存在）→ 整节删除；模块跳转改 `⌘1 / ⌘3`。
- `docs/README.md`：新增「最后核对」列与核对规则；未逐条核对的写 `待核`，不盖章。
- 旧文档提到的 `docs/DEPLOY.md` **不存在**，发布内容在 `docs/RELEASE.md`。

### B.7 仍未复核的部分（别当已核）

- `PLUGIN_DEVELOPMENT.md`（API 面最大，需对着 `frond-plugin-sdk` 逐节核）、`RELEASE.md`
  （与 `.github/workflows` 一致性）、`ROUTING.md`、`MIGRATIONS.md`、`COMPONENTS.md`、
  `DESIGN_TOKENS.md`、`THEME_AND_VOICE.md`、`SIGNING_MAC.md`、`PLUGIN_QA_CHECKLIST.md`。
- 本附录的覆盖率只有 Windows 读数，macOS 主基线待真机复跑。

### B.8 B6 无障碍：正文说「结果列表还是无 role 的 div」是**错的**（2026-12-03）

复核发现 `role="listbox"` / `role="option"` / `aria-selected` / `aria-activedescendant`
在基线快照（`8446ff2`）里就已经存在，`e2e/a11y.spec.mjs` 也一直在测三者连通。正文那条
按「aria- 只有 7 处」推出「列表没 role」，是**计数推断压过了源码**，别当事实。

真正缺的是四件事，本轮补齐：

| 缺口 | 后果 | 修法 |
| --- | --- | --- |
| 分区标题是 listbox 的裸子 div | 读屏会把「结果 / 文件」念成空选项，选项数虚高 | 每区包 `role="group"` + `aria-label`，可见标题 `aria-hidden` |
| 没有结果数播报 | 读屏用户不知道「还剩几条」，只能一条条听 | `aria-live="polite"` 的 sr-only 段落：`共 N 个结果` / `无结果` |
| 数字徽标 1-9 被念出来 | 每行末尾多一个无意义数字 | `aria-hidden="true"`（纯键盘提示） |
| 动作面板过滤框是裸 input | ↑↓ 换行时读屏不播报，面板等于哑的 | `role="combobox"` + `aria-controls` + `aria-activedescendant`，option 补稳定 id |

外加全局 `prefers-reduced-motion`（此前全仓没有）。证据：`resultsPaneAria.test.ts` 5 条
+ `e2e/a11y.spec.mjs` 3 条（Windows 实跑通过，⌘K 已按平台取修饰键）。

### B.9 顺带发现：`a11y.spec` 也在搜「录屏」

同一处历史遗留（见 B.4 N4）在 `e2e/a11y.spec.mjs` 出现两次，都是 0 结果。已改 `QUERY = '番茄'`。
`e2e/` 里现在没有活的「录屏」查询词。

### B.10 B4 命令级 deep link 落地（2026-12-03）

`frond://run/<key>?<argId>=<value>` 全链路打通，四段分工：

| 段 | 位置 | 职责 |
| --- | --- | --- |
| 解析 | `launcher/frondUrl.ts` | 新 `{ kind: 'command'; key; args }`；key 解码 + 上限（256 字符 / 20 个参数 / 2048 值） |
| 路由 | `main/index.ts` `routeFrondUrl` | 唤起胶囊 → `launcher:run-deeplink`；冷启动等 `did-finish-load` |
| 桥 | `preload` `onRunDeepLink` | 事件订阅 + 退订，照 `onRunMcpTool` 的形制 |
| 执行 | `composables/useDeepLinkLaunch.ts` | 在**当前命令表**里查 key；冷启动重拉一次；带参数进内联槽 |

两条设计取舍值得记住：

1. **主进程不做白名单**。它手里没有命令注册表，硬编码一份必然与渲染端漂移；key 最终要过
   「命令表里有没有」这一关，查不到只 log 不弹窗。
2. **参数齐了才提交**。缺必填就停在槽态（`slotValuesFromArgs` → `missingRequiredIndexes`），
   绝不拿半填参数执行——那会让人以为命令坏了。

顺带为过体量棘轮（LauncherApp 992→1038 又压回 990）拆出两个 composable：
`useDeepLinkLaunch`（深链执行段，6 条单测）与 `useFallbackCommands`（兜底命令配置+派生）。
