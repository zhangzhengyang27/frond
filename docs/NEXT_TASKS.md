# Frond · 剩余任务与换机交接

> 2026-12-03 基线。换电脑后从这里接手，不必重读全部历史；项目全貌见
> `docs/PROJECT_DOSSIER_2026-12-02.md`，历史坑见 `HANDOFF.md`。

## 0. 当前基线

| 项 | 值 |
| --- | --- |
| 分支 / HEAD | `main` / `5463a7b` |
| 版本 | v0.3.0（tag，2026-10-08） |
| Node / pnpm | 22.23.2 / 9.12.3（`packageManager` 已锁） |
| 单测 | 263 文件 / 1622 用例（+2 todo）全绿 |
| 类型 / 构建 | `pnpm typecheck`、`pnpm build` 通过 |
| 体量棘轮 | `KNOWN_OVER_1000` 已清零，`MAX_LINES = 1000`，全仓无超 1000 行源文件 |

## 1. 本轮已完成（不要重做）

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

## 2. 剩余任务

### P0 · 发布门槛（需要拍板，未动工）

- **N1 签名 / 公证（Q1）**：申请 Apple Developer（$99/年）并打通，或先做自签 dry-run 验证流程。
  影响：安装信任链、自动更新、用户首次打开摩擦。
- **N2 发布节奏（Q5）**：每月一个小版本（0.4 / 0.5…），还是攒到 v1.0 一次发。
  影响：自动更新链路的验证频率、反馈环长度。

### P1 · 功能（B 线）

- **N3 选择 B 线下一批（Q3）**：
  - A：`B3 链接预览` + `B4 frond://` 命令级 deep link；
  - B：`B6 无障碍补全`（结果列表 `role=listbox/option`、`aria-selected`）；
  - C：主题市场（B14）。
  推荐 A：与启动器主路径最近，且能复用现有结果列表。
- **N4 修 `e2e/ai-action.spec.mjs`（2 条红）**：`searchInCapsule('录屏')` 20s 内 0 结果，
  与该 spec 的 `FROND_SKIP_BUILTIN_PLUGINS=1` 前提冲突。二选一：
  改成不依赖内置插件的查询，或重写成钉「划词 → 动作面板 → 选中动作」的新 spec。
- **N5 处理 `e2e/launcher.spec.mjs`**：原件丢失导致 skip；重建「⌘K / 输入 / 回车执行」覆盖，或删除该文件并同步 CI 列表。

### P2 · 工程债（可选，按收益排）

- **N6 分层债专项**：`src/shared` → `src/main` 仍有 51 条类型依赖，集中在
  `src/shared/ipc/contract-types.ts`。方向是「线格式类型独立定义在 shared、不再从 main 派生」，
  属独立专项，不要顺手做。
- **N7 文档剩余核校**：`docs/PLUGIN_DEVELOPMENT.md`、`DEPLOY.md`、`docs/README` 的
  「最后核对日期」与内容是否仍与 v0.3.0 一致；补齐每篇文档的核对日期。
- **N8 死代码**：`ipc/screenshotHistory.ts` 与 `ScreenshotRepository` 已于 2026-12-02 核实
  **不在仓库**（HANDOFF §12 的待清账第 1 条作废，别再找）。剩余真实问题：
  `ScreenshotIndexService` 把「图里没有字」记为 `failed`，语义应为 `done` + 空文本。
- **N9 打包**：`node-screenshots*` 加入 `electron-builder.yml` 的 `asarUnpack`（历史遗留，未做）。
- **N10 刷新覆盖率基线**：`pnpm test:coverage` 重跑，把 Statements / Lines / Branches / Functions
  写回本文件与 dossier（当前引用的是 B2 后的旧值）。

## 3. 换机开箱

```bash
git clone https://github.com/zhangzhengyang27/frond.git
cd frond
corepack enable
pnpm install --ignore-scripts   # Python 3.14 删了 distutils 时的兜底；正常可先直接 pnpm install
pnpm test                       # 263 文件 / 1622 用例
pnpm build
pnpm dev
```

注意：

- **原生模块**：`better-sqlite3` / `node-screenshots` 若 ABI 不匹配，`pnpm rebuild better-sqlite3`；
  node-gyp 重建需要 `setuptools`。
- **macOS 授权**：辅助功能（全局热键 / 划词捕获 / 文本扩展）、屏幕录制（AI 前台上下文）。
  换机后 bundle id 相同也会重新出现待授权提示。
- **测试坑**：`mcp.tools` 测试依赖 PATH 里的 `node`——`process.execPath` 路径含空格会被
  `sanitizeMcpServers` 拒绝；`pluginManifestAudit` 会过滤 `.DS_Store`。
- **e2e**：`pnpm test:e2e:smoke` 的 12 条是当前可用基线；全量 e2e 有已知红
  （`ai-action` 2 条；历史上 `density` 2 + `market-index` 5），不要把已知红当回归。

## 4. 不要做

- 不要往 `KNOWN_OVER_1000` 加条目——清单已空，新增即红灯；确需突破必须同时改 `MAX_LINES` 并写明理由。
- 不要把 `ipc-contract.ts` 合回单文件：`ipcContract` 门禁与 `sharedLayering` 基线都已按
  「聚合文件 + `ipc/*` 分片」适配。
- 不要用 e2e 验证纯拆分改动：拆分只跑 `typecheck` / 单测 / `build`（当前口径）。
- 不要清理 `ScreenshotRepository`：已不存在。

## 5. 每次提交前

```bash
pnpm typecheck && pnpm test && pnpm build
```

纯重构批次可只跑 `pnpm typecheck:web`（渲染层）或 `typecheck:node`（主进程）+ 相关测试，
但合并前必须全量。
