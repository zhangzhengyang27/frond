# Frond · 剩余任务与换机交接

> 2026-12-03 基线（C 线收口 + 交接批清账后）。换电脑后从这里接手，不必重读全部历史；
> 项目全貌见 `docs/PROJECT_DOSSIER_2026-12-02.md`，历史坑见 `HANDOFF.md`。

## 0. 当前基线

| 项 | 值 |
| --- | --- |
| 分支 / HEAD | `main`（N6 + N11 + N7 文档已提交；15 个本地提交未推送） |
| 版本 | v0.3.0（tag，2026-10-08） |
| Node / pnpm | 22.23.2 / 9.12.3（`packageManager` 已锁） |
| registry | `https://registry.npmmirror.com`（用户级 `.npmrc`）；Electron 二进制 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` |
| 单测 | **229 文件 / 1564 通过 + 6 skipped + 2 todo**（2026-12-04，Windows 实测，`pnpm exec vitest run`） |
| 类型 / 构建 / 静态检查 | `pnpm typecheck`、`pnpm build`、`pnpm lint`（0 error）通过 |
| e2e | smoke 12/12（B3 批后复跑）；`launcher` 3/3 + `a11y` 3/3（B3 批复跑）；`ai-action` 2/2；**全量 126：118 passed / 0 failed / 8 skipped**（Windows 收口，见 `docs/E2E_WINDOWS.md`） |
| 覆盖率 | Windows：Statements 55.61% / Branches 49.86% / Functions 51.85% / Lines 56.65%（macOS 主基线待真机复跑） |
| 体量棘轮 | `KNOWN_OVER_1000` 已清零，`MAX_LINES = 1000`，全仓无超 1000 行源文件 |

> **旧文档的「263 文件 / 1622 用例」是单测 + e2e 混算**（221 单测文件 + 41 e2e spec；
> 1498 单测用例 + 124 e2e 用例）。单测口径只算 vitest：见上表。别再拿它当单测基线。

## 1. 已完成（不要重做）

- **C1 文档真相**：ROADMAP / DECISIONS / DB_SCHEMA / HANDOFF 四份已对齐代码。
- **C4 测试安全网**：`test:coverage` + v8 覆盖率；修了 `.DS_Store`、`process.execPath` 两处测试环境脆弱点。
- **B2 屏幕上下文**：`ai:frontmostContext` + AI 页开关（默认关闭）。
- **B1 划词 Quick AI**：模拟 ⌘C 捕获选中文本 → 动作面板（解释/翻译/总结/改写）→ AI 页；热键可配置（默认 `⌘⇧Space`）。
- **C3 巨型文件拆分（全部收口）**：

| 文件 | 原 | 现 |
| --- | --- | --- |
| `renderer/src/launcher/LauncherApp.vue` | 2228 | 992 |
| `renderer/src/views/SettingsView.vue` | 1816 | 958 |
| `renderer/src/views/snippets/components/Editor.vue` | 1683 | 966 |
| `renderer/src/views/pomodoro/index.vue` | 1598 | 886（711 行 CSS 外置） |
| `renderer/src/views/settings/LauncherManagePanel.vue` | 1213 | 984（3 个 composable） |
| `shared/ipc-contract.ts` | 1354 | 100（聚合）+ `shared/ipc/*` 六家族分片 |

- **2026-12-03 交接清账批**：
  - **N4 ai-action e2e（已修）**：查询词从「录屏」改成「番茄」。录屏模块 2026-10-05
    已整体移除，原查询在**任何**环境都是 0 结果——原诊断「与 `FROND_SKIP_BUILTIN_PLUGINS=1`
    冲突」不成立。换成 `module:pomodoro`（静态命令行，不依赖插件安装）。2/2 实跑通过。
  - **N5 launcher e2e（已重建，B62 销账）**：按 B62 的方向重写胶囊主链路
    （唤起 → 搜索 → 键盘选中 → 回车开沉浸窗 → 搜索历史落库；再唤起 ESC 收起）。
    2/2 在 Windows 实跑通过。
  - **N8 复核**：`ScreenshotIndexService` 的「无文字记 failed」**早已修**（2026-09-25，
    `done` + 空文本）；同一语义在 `ClipboardHistoryService` 里还留着，**本轮修掉**并补 3 条单测。
  - **N9 复核**：`node-screenshots*` **早已在** `electron-builder.yml` 的 `asarUnpack`
    （`3798c39` mac 双架构批）。本条作废。
  - **跨平台测试修复**（Windows 全量跑暴露、会让 Windows CI 红）：
    `sharedLayering` 违规路径按正斜杠归一；`market` 穿越用例在 Windows 用 junction；
    `e2e/global-setup` 用 `npm.cmd`（Node 不允许直接 execFile 一个 .cmd）。
  - **e2e 里第二处「录屏」查询**：`a11y.spec.mjs` 也搜「录屏」（同样 0 结果），一并改成
    `QUERY = '番茄'`；顺带把 ⌘K 改成按平台取 `Meta` / `Control`，这条 spec 现在 Windows 也能跑。
  - **文档**：`DECISIONS.md` 删掉重复的一行「复审结论见 Decision-012」；
    `docs/README` 增「文档新鲜度」表；`PROJECT_DOSSIER` 附录 B 记本次复核增量。
  - **`pnpm lint` 从 62 error 清零**（2026-12-03，CI 的 lint 门禁此前实际是红的）：
    死代码（`LauncherApp` 6 个 C3 拆分遗留 import、`SettingsView` 2 个未用组件、
    `Editor.vue` 9 个未用解构/导入）删除；`SnippetHeader` 的描述开关从直改 prop 改成
    既有的 `toggle-description` 事件（父组件本来就监听着，行为不变）；
    `resultsPaneAria` 测试的 `wrapper.element` any 收窄一次；`clipboardOcrStatus`
    的 `vi.fn()` 补签名；`useSnippetCodeSearch` 的 CodeMirror addon 用结构化类型收窄；
    `e2e/launcher.spec` 删掉未用常量。**0 error / 1129 warning**（warning 属存量，
    CI 只拦 error），`pnpm lint` 现在 exit 0。

## 2. 剩余任务

### P0 · 发布门槛（已拍板，见 DECISIONS-014 / 015）

- **N1 签名 / 公证 → 暂缓**：当前没有 Apple Developer 账号与证书。按未签名分发准备，
  1.0 前再决定是否投入；后果与补偿见 `DECISIONS.md` Decision-015。
- **N2 发布节奏 → 已定：攒到 v1.0 一次发**（Decision-014）。中间不发小版本，
  用 `build:unpack` + `release:preflight` 做半自动演练，避免更新链路到发版才验。

### P1 · 功能

- **N3 → 已定：三条全做**，顺序 **B6 → B4 → B3**（Decision-016）：
  - [x] **B6 无障碍**（2026-12-03）：结果列表补 `role="group"` 分区（可见标题 `aria-hidden`）、
        结果数 `aria-live` 播报、数字徽标对读屏隐身；动作面板过滤框接成 combobox +
        `aria-activedescendant`；全局补 `prefers-reduced-motion`。
        单测 `resultsPaneAria.test.ts` 5 条 + `e2e/a11y.spec.mjs` 3 条（Windows 实跑通过）。
  - [x] **B4 命令级 deep link**（2026-12-03）：`frond://run/<key>?<argId>=<value>` 已通。
        `parseFrondUrl` 认 `run` 路由（key 编不编码都行，参数走 query）；主进程 `routeFrondUrl`
        负责唤起胶囊 + 转交 `launcher:run-deeplink`（冷启动等 `did-finish-load`）；
        renderer 侧 `useDeepLinkLaunch` 在**当前命令表**里查 key，带参数走内联槽
        （`slotValuesFromArgs` 按 `slot.id` 填，必填齐了直接提交，缺的停在槽态）。
        边界：只支持 ≤2 个文本格（`argLayoutOf` 判 inline），dropdown / 3 格以上仍进 FormPage；
        主进程不做白名单（它没有命令表），未知 key 只 log 不弹窗。
        证据：`frondUrl.test.ts` 21 条、`deepLinkLaunch.test.ts` 6 条、`argSlots.test.ts`
        新增 4 条；`launcher.spec` 第 3 条 e2e 在 Windows 实跑通过。
  - [x] **B3 链接预览**（2026-12-03）：选中用户自建 quicklink 时才抓 OG（不在输入时预抓）。
        解析层 `src/shared/linkPreview.ts`（`parseLinkPreview` OG→Twitter→原生，图必须 http(s)）；
        主进程 `src/main/launcher/linkPreview.ts` 照 favicon 范式做内网拦截 + 逐跳重定向校验 +
        DNS 钉住 + 8s 超时 + 页面 1MB / 图 2MB 上限；落库 `launcher_link_previews`
        （migration 035，`status∈{ok,empty,error}`，不参与同步），图落 `userData/link-previews/`。
        缓存：ok/empty 7 天，error 10 分钟（临时失败不钉死）。UI 在右侧详情面板顶部加
        `LinkPreviewCard`（`object-fit: cover`，未接图像库，所谓缩略图=原图 + CSS 裁切），
        `useLinkPreview` 带竞态守卫（快速换行时旧响应作废）。
        证据：`linkPreview.test.ts`（shared 13 条 / composable 4 条）全绿，全量 226 文件
        1532 通过，`launcher` + `a11y` e2e 6/6（Windows 实跑）。
- **N6 分层债专项（已完成，51 → 0）**：`src/shared` 不再从 `src/main` 派生任何类型，
  分层门禁基线已归零（`BASELINE_VIOLATING_FILES=[]`、`BASELINE_IMPORT_COUNT=0`）。
  做法：线格式类型按域定义在 `src/shared/wire/`，main 反向 import 再原路 re-export；
  IPC 面用「结构接口 + 显式结果形状」，主进程实现仍可自由重构，新通道只能引用 shared。
  - 第一批（51 → 29）：`wire/plugins.ts`（插件/市场/热键/权限/MainAction）、
    `wire/system.ts`（通知、系统/硬件、剪贴板、回收站、浏览器标签、词典、窗口、应用、
    文件搜索、归档、片段导入）、`wire/preferences.ts`（编辑器/偏好/主题拒绝）；
    ≈20 个 main 模块改为 import + 原路导出，调用方零改动。
  - 第二批（29 → 27）：`probeGlobalKeys` / `dispatchMainAction` 的 `ReturnType` 改成显式
    结果类型；`SyncConfig` 迁到 `wire/launcher.ts`。
  - 第三批（27 → 0）：数据域 `wire/data.ts`（Tag / Reminder / Note / Snippet / Folder 及
    对应 store/repo 接口）、`wire/pomodoro.ts`（番茄钟 DTO + `PomodoroDataStoreApi`）、
    `wire/mcp.ts`（MCP 配置/工具/视图/概览）；其余函数派生型（market / devPlugins /
    runtime / cloudBackup / dataSync / calendar / alias / clipboard / focusShield /
    screenshot / fileIndex / scriptCommands / testConnection）逐个改成显式结果形状。
  - 收尾：`src/preload/index.ts` / `index.d.ts` 原来直接转发 `../main/**` 类型，是
    `typecheck:web` 拖入主进程的真正入口；现全部改指 `wire/*`，截图源窗口类型独立到
    `wire/screenshot.ts`。`tsc --listFilesOnly` 实测 web 编译面已无 `src/main/**`。
  - 关键坑：禁止用「起始→结束标记」整段替换删类型（会吞掉中间函数/变量，本专项踩过 3 次）；
    只做精确块替换，改完立刻 `pnpm typecheck`。基线只许下调，现已无下调空间。
  - 验证：`pnpm typecheck`（node + web）、全量 226 文件 / 1533 通过、`pnpm lint` 0 error、
    `pnpm build` 均通过；分层门禁 2 条（shared + preload）全绿。

### P2 · 工程债（可选，按收益排）

- **N7 文档逐篇复核（已完成，2026-12-03）**：
  - `PLUGIN_DEVELOPMENT.md`：对着 `src/preload/index.ts` 的 devPlugins* / marketUpdate /
    onDevPluginsChanged 绑定、`launcher:devPlugins:*` 通道、市场索引字段与 sha256 口径抽核，
    结论一致；修掉重复的 `## 6` 标题（修订记录改为 `## 8`）。
  - `RELEASE.md` 与 `.github/workflows` 对照：tag 守卫、`--publish=never`、SHA256SUMS、
    win/linux matrix 注释均一致；**两处真问题已修**——① workflow 的
    `CSC_IDENTITY_AUTO_DISCOVERY` 原来写死 `false`，与文档「五项 secret 到位即生效」矛盾，
    改成按 `MAC_CSC_LINK` 是否为空自动切换；② CI 的 preflight step 原来只透传 `GH_TOKEN`，
    看不到签名 secret，现在四个签名/公证变量一并透传（否则那条 warning 永远不会消失）。
    `docs/README` 的新鲜度表已把这两篇从 `待核` 改成 `2026-12-03`。
  - 2026-12-03 本轮：`COMPONENTS.md` 按实际 `components/ui` 的 U 前缀组件重写（旧 L 前缀稿
    从未落地）；`POSITIONING.md` 修正截图能力「已下线」、文件搜索只写 mdfind、插件市场
    UI 三处过期事实；`ROUTING.md` 补 `/plugins-center`、修正 `/launcher` 重定向与
    三入口页（旧文误写四入口，含已删的 `screenshot.html`）。
  - `MIGRATIONS.md` 已补到 035：补读 031–035、删掉已消失的 v3/`dataMigrationsRecording` 描述、
    把 electron-store 子步从 5 改为 3，并按现码重写 §5 缺陷现状（#1 部分修复、#2/#4/#7 已消失、
    #5/#6 仍在）。正文其余 2026-09-23 行号未逐条重验，文首已注明。
  - `DESIGN_TOKENS.md` 对照 `tokens.css` 抽核：亮色 brand/radius/shadow 一致，修正暗色
    `surface-0..3` 四个值与 `text-muted`（v5 已提亮到 `#8A92A0`）。
  - `THEME_AND_VOICE.md` 复核：IPC 契约文件随 N6 拆到 `src/shared/ipc/core.ts`、胶囊观感档
    逻辑随 C3 拆到 `useCapsuleAppearance.ts`，相关路径与设置页行号已更新；主题注入/校验/
    摘除链本身未变。
  - `SIGNING_MAC.md` 复核：`build/` 四项资产已齐（entitlements 主/从 + icon.icns/png），
    `release:preflight` 已接入 package.json 与 CI `--strict`，SHA256SUMS / `latest-mac.yml`
    已上传、publish 目标已是真仓库；§8 五条口径全部关闭。证书/公证仍未跑，§6/§7 保持【未跑】。
  - **N7 文档批次完成**：`COMPONENTS` / `POSITIONING` / `ROUTING` / `MIGRATIONS` /
    `DESIGN_TOKENS` / `THEME_AND_VOICE` / `SIGNING_MAC` 均已复核（`PLUGIN_DEVELOPMENT`、
    `RELEASE` 在前一批完成）；`README.md` 新鲜度表全部落日期。
- **N10 覆盖率主基线**：本轮只有 Windows 读数（见 §0）。macOS 是出货平台，需在真机
  `pnpm test:coverage` 复跑一次，把 macOS 的四个百分比写进 §0 和 dossier（注明平台与日期）。
- **N11 e2e 全量在 Windows 的平台红（已完成并清零，2026-12-03）**：41 个 spec，
  收口前 127 条 103 passed / 12 failed / 8 skipped / 4 did not run；逐条归因与证据见
  `docs/E2E_WINDOWS.md`。本轮已处理：
  - **MCP 空格路径真 bug**：`process.execPath` 在 Windows 含空格被 `mcp/store.ts` 的
    `command.includes(' ')` 拒收 → 改为含空格时用 `existsSync` + `statSync().isFile()`
    判断真实可执行文件，存在则放行，`node fixture.js` 整串仍拒收；补 2 条单测。
  - **capsule 位置记忆**：Windows 程序化 `setBounds` 只发 `move` 不发 `moved` →
    `launcher/window.ts` 同时监听 `move` / `moved`，共用 400ms debounce。
  - **测试时序/平台假设**：UDrawer 外点改 `toBeHidden` Web-First 断言；
    onboarding 屏幕录制增加 `unsupported` 分支（Windows 无 TCC，不显示「打开设置」）。
  - **market 过期 spec**：`e43c99a` 已移除设置页插件市场区块；5 条旧 UI 用例改写为
    4 条 IPC 契约用例（打包索引、http 拒绝、https 落库、拉取失败不清空）。
  - 结果：**126 tests = 118 passed / 0 failed / 8 skipped**；8 skipped 全是显式
    macOS 专属路径（`capsule-actions` 5、`file-index*` 3），不是红。
  - 门禁：`pnpm typecheck`、`pnpm build`、全量 226 文件 / 1535 通过、`pnpm lint`
    0 error 均通过；Windows 日常快速门禁仍可用 `pnpm test:e2e:smoke`（12/12）。

## 3. 换机开箱

```bash
git clone https://github.com/zhangzhengyang27/frond.git
cd frond
corepack enable
pnpm config set registry https://registry.npmmirror.com
export ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/   # Windows: $env:ELECTRON_MIRROR=...
pnpm install          # 国内网络建议直接配镜像；Electron postinstall 走上面那个 mirror
pnpm test             # 226 文件 / 1535 通过（Windows）
pnpm build
pnpm dev
```

注意：

- **原生模块**：`better-sqlite3` / `node-screenshots` 若 ABI 不匹配，`pnpm rebuild better-sqlite3`；
  node-gyp 重建需要 `setuptools`。
- **Electron 下载**：`ELECTRON_MIRROR` 不配时 postinstall 会从 GitHub Releases 拉，
  国内网络常见 `ECONNRESET`；配了镜像后 `node node_modules/electron/install.js` 可单独补下载。
  若 install 在 postinstall 阶段失败，包其实已就位，补完二进制再跑一次 `pnpm install` 即可收尾。
- **macOS 授权**：辅助功能（全局热键 / 划词捕获 / 文本扩展）、屏幕录制（截图采集与 AI 前台上下文）。
  换机后 bundle id 相同也会重新出现待授权提示。
- **测试坑**：`mcp.tools` 测试依赖 PATH 里的 `node`；`sanitizeMcpServers` 已支持含空格但真实存在的
  可执行文件路径（N11，`existsSync` + `statSync().isFile()`），`node fixture.js` 整串仍会被拒；
  `pluginManifestAudit` 会过滤 `.DS_Store`。
- **e2e**：`pnpm test:e2e:smoke` 的 12 条是快速门禁；全量 126 条 Windows 实测
  **118 passed / 0 failed / 8 skipped**（8 条为显式 macOS 专属路径），已知红已清零，
  账见 `docs/E2E_WINDOWS.md`。

## 4. 不要做

- 不要往 `KNOWN_OVER_1000` 加条目——清单已空，新增即红灯；确需突破必须同时改 `MAX_LINES` 并写明理由。
- 不要把 `ipc-contract.ts` 合回单文件：`ipcContract` 门禁与 `sharedLayering` 基线都已按
  「聚合文件 + `ipc/*` 分片」适配。
- 不要用 e2e 验证纯拆分改动：拆分只跑 `typecheck` / 单测 / `build`（当前口径）。
- 不要清理 `ScreenshotRepository`：已不存在。
- 不要再把「录屏」当可用模块/查询词：模块 2026-10-05 已移除，只有历史表与迁移。

## 5. 每次提交前

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

纯重构批次可只跑 `pnpm typecheck:web`（渲染层）或 `typecheck:node`（主进程）+ 相关测试，
但合并前必须全量。
