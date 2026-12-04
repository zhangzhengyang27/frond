# Frond · 关键决策记录（ADR-lite）

记录日期：2026-07-26

## Decision-001 · Slogan 选择

**决策**：C — _Tools that breathe with your day._

**理由**：贴合"叶"的概念，传递常驻、不打断、可感不可见的调性，避免直接喊"工具集"的工程味道。

---

## Decision-002 · 1.0 范围

**决策**：9 个模块精细化到商用级；**本地音乐**和**代码片段**1.0 期间不动。

**理由**：

- 这两个模块当前相对完整，强行改会引入更多 bug
- 把精力集中到能带来用户感知升级的模块（截图/录制/壁纸/搜索）
- 1.0 后第一迭代立即补齐这两个

**实施**：见 `MODULE_TIERS.md` 的 "1.0 实际改的 9 个模块" 清单。

---

## Decision-003 · 账号系统

**决策**：1.0 不做，2.0 再说。

**理由**：符合"本地优先"差异化叙事；1.0 用户量小，账号收益不抵开发成本。

**后续动作**：2.0 启动时重新评估。

---

## Decision-004 · 云同步

**决策**：暂时不做，写入后续计划（roadmap）。

**替代方案**：1.0 提供"导入 / 导出 JSON"作为数据迁移的最小可行方案，让用户在多设备之间至少能"手动同步"。

**后续动作**：在 `docs/ROADMAP.md`（待创建）列入 2.0+ 待评估项。

---

## Decision-005 · 商业模式

**决策**：D — 开源（GitHub 公开发布）。

**影响**：

- 移除一切与"账号 / 订阅 / 付费功能"相关的暗示（避免误导用户）
- README、官网、About 页都需要开源项目的话术
- 1.0 发布前需选 License（建议 MIT 或 Apache 2.0）
- 移除作者邮箱占位等（package.json 当前的 `"author": "example.com"` 必须替换）

**注意**：开源对"商业化"叙事有冲突，但用户明确选了开源。后续所有文档避免"商用术语"。

---

## Decision-006 · 1.0 不做的项

| 不做项     | 备注                                            |
| ---------- | ----------------------------------------------- |
| 插件系统   | 推迟到 2.0                                      |
| AI 能力    | 推迟（与不做云同步一致，避免 1.0 引入外部依赖） |
| 自定义主题 | 1.0 仅提供浅色 / 深色 / 跟随系统                |
| 多语言     | 1.0 仅中文，但 vue-i18n 框架要接好              |

---

## Decision-007 · 技术栈调整

**决策**：C — 引入 SQLite（better-sqlite3），用于图片库 / 录制历史的存储。

**理由**：

- 当前 electron-store 是 JSON 文件，图片库和录制历史这类条数大、查询多的场景不合适
- better-sqlite3 是同步 API，简单且快
- 仅在主进程使用，对渲染进程暴露 IPC

**实施要点**：

1. 主进程封装 `Database` 服务（`src/main/services/DatabaseService.ts`）
2. 图片库表 `photos(id, file_path, file_name, file_size, width, height, created_at, imported_at, modified_at, is_favorite)`
3. 录制历史表 `recording_history(id, file_path, duration, created_at, thumbnail_path)`
4. 录制标记表 `recording_markers(id, recording_id, time_ms, label, color)`
5. 旧的 JSON 数据一次性迁移脚本（`scripts/migrate-to-sqlite.ts`）

**保留 electron-store 的场景**：

- `preferencesStore`（设置项）
- `musicStore`（播放列表）
- `wallpaperStore`（收藏的壁纸）
- 其他轻量配置

**待验证项**：

- better-sqlite3 在 macOS arm64 的原生编译（pnpm 已配 `onlyBuiltDependencies`，应能自动 rebuild）
- 在 Windows 上 electron-builder 是否正确打包 native 模块

---

## Decision-008 · 截图模块下线（2026-09-17）

**决策**：从应用中整体移除截图功能（含贴图 Pin 与截图历史），功能已在独立项目中实现维护。

**理由**：

- 截图能力由独立项目承接，本应用内重复维护两套实现
- 精简启动包体与主进程初始化成本（原截图模块按需懒加载 + 常驻 BrowserView）

**实施**：

1. Migration 028 `remove_screenshot`：drop `ss_screenshots` 表与索引（幂等）
2. 删除主进程 `modules/screenshot.ts` / `ScreenshotService` / `ipc/screenshotHistory` /
   `ipc/pin` / `PinService` / `repos/ScreenshotRepository`，及渲染层 `views/screenshot/`、
   `screenshot.html` 多页入口、启动器 ShotsPage / 统一搜索截图源
3. shared 层同步收敛：MODULES 去掉 screenshot、IPC 契约删除 `screenshot.*` 通道、
   命令层删除 `action` 类型（唯一消费方是截图）与 `screenshotItem` / `shots`
4. ⌘1 随之空出，不重排 ⌘2-4（见 `useModuleShortcuts` 注释）

**保留的共用设施**：`image://` 协议、`tag_tags`、`usage_records`、tesseract.js（剪贴板历史 OCR 仍用）。

---

## Decision-009 · Raycast 对齐定位修订（2026-09-17）

**决策**：基于 `docs/RAYCAST_GAP_ANALYSIS_V4.md` 的差距结论，修订三项「明确不做」：

1. **Calendar 集成**：推翻不做，立项完整对齐（分期：只读 → My Schedule → Create Event → 入会识别/自动入会）；本地假数据日历页由真实系统日历数据替代
2. **AI 融合四候选**：立项（截图 OCR 后处理 / 笔记·片段摘要 / 剪贴板语义整理 / 番茄钟日报）；「不做 AI 平台化」维持
3. **轻量多设备同步**：立项（配置 / 片段 / Quicklinks / 别名 / 热键等小数据经 WebDAV 加密拉平）；账号与全量双向同步仍不做。
   **2026-09-17 补充（用户确认）**：范围扩为 配置+热键基底 / 代码片段 / 笔记+提醒 / 番茄钟数据（剪贴板历史与录屏仍排除）；冲突策略 = 后写覆盖 + 拉平前本地快照（保留 5 份）；bundle 以 WebDAV 口令派生密钥 AES-256-GCM 加密

**理由**：三项均为 V4 报告中 P0 级空缺，且为 Raycast 用户切换的核心体验；此前不做的约束经用户 2026-09-17 决策解除。

---

## Decision-010 · UI/交互对标 Raycast 的两项视觉拍板（2026-09-18）

**背景**：基于 `docs/UI_ALIGNMENT_CHECKLIST.md`（computer-use 真机 AX 测量 Raycast 2.2.0 逐页基准）实施 UI 对标时，两项存在方向选择，用户拍板：

1. **强调色（V8）**：launcher 全范围强调色弃 systemBlue（#007aff/#0a84ff），改用 **Raycast 品牌红 #FF6363**（含 soft/strong/badge/accent-bg 派生档，亮暗两档成对）。主窗口套件（SettingsView / 番茄钟 / 录屏等）不属克隆面，维持系统蓝不变。**（已被 Decision-018 覆盖：v6 全站统一 Raycast 语言）**
2. **剪贴板列表行密度（I8）**：对齐 Raycast **单行**（标题 + 数字徽标 1-0，38px 行高）；类型/来源/时间等元数据收进右侧详情栏（此前为两行 51px）。

**落点**：第一批提交 660ebac（V8 + I8 随骨架批次落地）；强调色派生 token 见 `styles/tokens.css` launcher 亮/暗两档。

---

## Decision-011 · 推翻「不做 AI 平台化」与「不做账号/云同步」（2026-09-20）

**决策**：基于 2026-09-20 全仓差距盘点（结论见 `docs/RAYCAST_PARITY_PLAN_V5.md`），
Decision-009 三项修订中的两项限制解除，以下原「不做」项转为立项：

1. **AI 平台化**：BYOM 多 provider（Ollama / OpenRouter / 自定义 OpenAI 兼容端点）、
   MCP client 最小面（连 stdio server、列 tools、注册为命令进根搜索）、Automations
   （定时跑命令/AI 任务）、Screen Awareness（焦点窗口内容作上下文）——分期见计划 P-4
2. **账号与双向云同步**：由 Decision-009 的「轻量单向拉平」扩为全量集合双向同步，
   冲突保留双副本而非静默覆盖——分期见计划 P-5

**维持不做**（本轮明确的例外）：

- **多语言 i18n**——用户 2026-09-20 追加更正，唯一维持项，UI 继续仅中文
- **跑未改动的 Raycast 商店扩展**——不引入 Node worker 运行时，生态走自建分发（`PLUGIN_DEV.md` 那条非目标声明继续有效）
- **移动端**——长期观望

**Why**：Raycast 2.0（2026-08-25 GA）后已把 AI 与听写移入 Pro、2026-09-10 起改按用量计费、
v2.3 上 AI Tasks/Projects/Automations、v2.2 上 BYOM；Frond 的 BYOK 单端点 Chat 已不构成 parity。
账号/同步同理——换机体验的差距无法再用「备份≠同步」解释掉。

**How to apply**：「本地优先」重述为**「本地优先 + 可选端到端加密同步」**。硬约束三条：
同步必须用户显式开启、默认关闭；加密密钥由本机/WebDAV 口令派生且不出本机；
**任何功能都不得要求先登录才能使用**。违反任一条即违背本决策。

**连带影响**：Decision-010 的「`--launcher-*` 不联动用户主题」需复审（计划 P-6.3），
本决策不直接推翻它，但 D3 之后「自定义主题不做」这条已不成立——用户主题文件已落地
（`main/modules/userThemes.ts`），缺的只是联动到启动器。
**复审结论见 Decision-012（2026-09-20）**：表面/文本这一组联动，强调色那条仍然有效。

---

## Decision-012 · 用户主题联动到启动器的边界（P-6.3 复审，2026-09-20）

**决策**：用户主题（`userData/themes/*.json`）现在会派生 `--launcher-*`，但**只到表面与文本**这一组，
共 12 个键：`bg` / `bg-elevated` / `popover-bg` / `border` / `hairline` /
`text` / `text-dim` / `text-muted` / `text-faint` / `selected-bg` / `result-hover` / `input-bg`。
**不联动**的两类：

1. **强调色**（`accent` / `accent-soft` / `accent-strong` / `selected-indicator` / `badge-bg` / `danger`）
   —— Decision-010 的独立拍板继续有效，与主窗口 `--brand-500` 不随 `core.accent` 覆写是同一条口径
2. **几何与阴影**（`radius` / `search-height` / `footer-height` / `detail-width` / `shadow` / `blur`）
   —— 不是颜色；胶囊窗尺寸由主进程算，主题插一脚只会对不齐

派生规则：深浅看 `core.bg` 的实际亮度而不是 `appearance` 字符串（与 `deriveFromCore` 同口径），
深色档**保留底色 alpha**（0.74），否则主题一开就把毛玻璃变成死色块；
`core` 落不进 hex/rgb 数值形态（hsl、颜色名）时一个键都不发——宁可整套保持 `tokens.css`，也不发半套。

**Why**：P-6.3 复审时的取舍是「换肤 = 换表面与文本」，而 Raycast 红是产品识别色，
不是主题变量；把两组混在一起会让"选了主题=整个 app 变样"变成默认预期，
而胶囊是全局快捷键唤起的识别面。默认不联动任何键（不选主题 = `tokens.css` 现状）这一条没变。

**落点**：`src/shared/themeFile.ts` 的 `launcherThemeVars()`（由 `themeToCssVars` 合并，
主窗与胶囊各自的注入器不用改）。证据：`themeFile.test.ts` 里 6 条（键集合逐一点名、
强调色与几何零命中、深/浅两档 alpha 结构、亮度判据、非数值 core 零输出）
+ `useUserTheme.test.ts` 1 条（派生值真走完渲染端注入白名单，否则是静默丢弃）
+ `e2e/user-theme.spec.mjs` 第 2 条（量胶囊根元素的计算样式，切回内置必须回到基线值）。

---

## Decision-013 · OCR「没认到字」不算失败（2026-12-03，统一两处实现）

**决策**：OCR 跑完但结果为空字符串时，状态记 `done` 并把文本置空，**不记 `failed`**；
只有识别过程抛错（worker 崩溃、超时、图片读不出来）才记 `failed`。

**Why**：`failed` 在数据里承担的是「这条要重试 / 这条坏了」，而「图里本来就没字」是正常终态。
把空文本当失败会带来三个连锁问题：

1. 截图索引页把纯图当异常，重试队列里堆一堆永远失败的条目；
2. 用户看到红色失败标记，以为是功能坏了；
3. 失败计数失真，真正该重试的（崩溃）被噪音淹没。

`done + null` 还能表达「扫过了、确实没字」，对 UI 和统计都够用；真要区分「没扫过」用 `pending`。

**落点**：`ScreenshotIndexService.runOcrBatch`（2026-09-25 已是此语义）与
`ClipboardHistoryService.runOcrJob`（2026-12-03 对齐，此前是 `text ? 'done' : 'failed'`）。
证据：`clipboardOcrStatus.test.ts` 三条（空文本 → `done` + 无 `ocrText`；有文本 → `done` + 文本；
抛错 → `failed`）。

---

## Decision-014 · 发布节奏：攒到 v1.0 一次发（2026-12-03，Q5 拍板）

**决策**：v0.3.0 之后不再对外发小版本，功能与工程债继续并进 `main`，到 v1.0 一次性发布。

**Why**：当前没有签名与公证能力（见 Decision-015），产出的是「装了要右键打开」的包。
每发一次都会留下 Gatekeeper / SmartScreen 的信任问题和支持成本，而 v0.x 的用户基数撑不起
这个代价；攒到 1.0 也省掉反复改版本号、changelog 与更新源的精力。

**代价与补偿**：自动更新链路在这段时间拿不到真实验证。补偿办法是把验证前移成半自动演练——
`pnpm build:unpack` 产包 + 手动覆盖安装 + `pnpm release:preflight` 卡配置，
不等到发版那天才发现更新挂了。v1.0 前必须补齐：签名证书（或明确写死「首次打开右键」）、
更新源、changelog、迁移说明。

---

## Decision-015 · 签名 / 公证暂缓：当前没有开发者账号（2026-12-03）

**决策**：N1 不做。在拿到 Apple Developer 账号与 Developer ID 证书前，按「未签名分发」准备，
1.0 前再决定是否投入 $99/年。

**后果（写清楚，别到时候当 bug 报）**：

- macOS：未签名 + 未公证的包从浏览器/微信下载后会被 Gatekeeper 拦，用户需右键「打开」
  或 `xattr -d com.apple.quarantine`；本机构建自用不受影响。
- 自动更新：没有签名就没有可信的更新身份校验，更新包只能靠 HTTPS + 哈希，防篡改强度下降。
- Windows：未签名 → SmartScreen「未知发布者」警告。

**落点**：`docs/RELEASE.md` 补「未签名版本安装说明」，并在 1.0 检查清单里把签名列为硬前置。

---

## Decision-016 · B 线三条全做，顺序 B6 → B4 → B3（2026-12-03，Q3 拍板）

**决策**：B6 无障碍、B4 命令级 deep link、B3 链接预览**都要**，按「小 → 大、依赖少 → 多」排：

1. **B6 无障碍**（S）：结果列表补 `role="listbox"` / `role="option"` / `aria-selected`，
   焦点走 `aria-activedescendant`。纯前端属性，能被刚重建的 launcher e2e 直接覆盖。
2. **B4 命令级 deep link**（S–M）：`frond://` 从现在的 launcher / settings / plugin 三条，
   扩到「任意命令 + 参数」，复用 `shared/argSlots.ts` 的参数槽协议。
3. **B3 链接预览**（S–M）：OG 卡 / favicon / 社交预览，涉及网络抓取与缓存，放最后便于独立回滚。

**Why**：B6 零依赖、立刻可测；B4 给 B3 提供「预览页可被深链唤起」的入口，先有路由再有页面；
B3 要碰网络与磁盘缓存，风险和回滚成本最高，放末尾。

**落地注记（2026-12-03，B3 完成）**：
- 预览卡放**右侧详情面板顶部**，不挤列表行；只在选中 `quicklink` 条目时抓，输入过程中不预抓。
- 缓存进 SQLite 新表 `launcher_link_previews`（migration 035），**不进同步**——它是可重建的抓取缓存。
  TTL 分两档：ok/empty 7 天，error 10 分钟（临时风控/断网不该把一条链接钉死一周）。
- OG 图落 `userData/link-previews/`，表里只存路径。仓库没有图像处理依赖，所以「缩略图」是
  **原图 + CSS `object-fit: cover`**，不额外引入 sharp 这类原生包；真要做像素级缩放另开任务。
- 抓取安全面复用 favicon 那套：`isLocalTarget` + DNS 钉住 + 手动跟随重定向（每跳重校验）+ 超时/体积上限。

## Decision-017 · 线格式类型以 `src/shared/wire/` 为单源（N6，2026-12-03）

**决策**：`src/shared` 不再从 `src/main` 派生 IPC 线格式类型。纯数据类型按域定义在
`src/shared/wire/{plugins,system,preferences,data,pomodoro,mcp,launcher}.ts`，main 侧改为
`import` 后原路 `re-export`，既有 `from '../launcher/xxx'` 调用方零改动。

**Why**：`typecheck:web` 会顺着 `src/shared/ipc/contract-types.ts` 的 `import type` 把主进程实现
拉进编译图，既慢又让 shared 事实上依赖 Electron 侧代码。线格式是两端契约，真理源应在 shared。

**边界**：纯数据 / 枚举 / DTO 进 `wire`；`ReturnType<typeof mainFn>` 这类函数派生型在契约侧
改成显式结果形状，或抽成只含 IPC 用到的「结构接口」（如 `TagStoreApi` / `PomodoroDataStoreApi`）。
迁移时禁止「起始→结束标记」整段删类型（会吞掉夹在中间的函数/变量），只做精确块替换，
改完立刻 `pnpm typecheck`。`src/preload/index.ts` / `index.d.ts` 也是 web 编译面入口，必须一起
改指 `wire/*`，否则主进程实现仍会被拖进来。基线在 `sharedLayering.test.ts`，本专项最终 51 → 0，
`tsc --listFilesOnly` 实测 web 编译面已无 `src/main/**`；新增 IPC 通道不得再从 main 引类型。

---

## Decision-018 · 视觉语言切到 Raycast Atelier，覆盖 D5 单 System Blue（2026-12-04）

**决策**：按用户在 <https://design.hagicode.com/zh-CN/> 的选择，全站采用 **Raycast** 设计语言，
力度为「激进重做」，范围「全站一起改」。

- 基底：`#07080a` / `#101111` / `#1b1c1e`，hairline 白 0.06–0.16，Inter + 正字距。
- 色相分工：**Dark** 端 Raycast Red `#ff6363` 只做品牌标点（Logo、选中条、危险、品牌强调），
  交互蓝 `#55b3ff` 负责焦点、动作、链接；**Light** 端按 `DESIGN.md` 派生 light token 取
  `#d30000` 作为 accent，focus ring `#ff4f4f`，蓝 `#138af2` 只做 info。
  **有意覆盖 D5（2026-09-30）** 的「全站单一 System Blue、Raycast 红退役」。
- Light 色板（DESIGN.md 派生）：`#fff7f7` 页面底 / `#f5eded` 卡片 / `#ede6e6` 高一级表面 /
  `#1d1515` 文本 / `#d30000` accent；不是自造近白日光版。
- 通用主按钮改为反色胶囊（`surface-inverse` + `--shadow-key`）；Pomodoro 模式 CTA 允许 accent 实心。
- 键帽独立材质（`--keycap-*` / `.keycap`），用于快捷键提示。
- 信息架构：设置页 248px 导航 + sticky 面包屑 + 980px 内容；启动器结果行红色左标条；
  插件中心改为状态点 + 统计胶囊 + 卡片列表。

**Why**：用户明确选择 Raycast，且认为原 macOS/System Blue 太素。设计站 Raycast 的
dark-first 语言在启动器场景与产品定位最匹配；Light 用同源派生色板保持品牌辨识，
Dark 用红标点 + 蓝交互维持可读语义。

**边界**：`shot-*` 恒定深色；`pomo-*` 仅模式色随 v6 Light 重映射；用户主题文件不覆盖强调色与几何（Decision-012 维持）。
亮色是 DESIGN.md 派生 light token，不是新增第二套设计系统。

**落点**：`tokens.css` v6 覆盖层、`global.css` 共享材质、`TopBar` / `SettingsView` /
`GeneralSettings` / 启动器三件套 / `PluginsCenterView`；`themeSchema` 同步 v6 值；
`useAppDark()` 取代组件内 `useDark()`，防止组件反向摘除 `html.dark`。

---

## Decision-019 · 恢复多 Provider，推翻 3571404 的单配置收敛（2026-12-04，DG-1）

**背景**：`3571404` 把 `AI_PROVIDERS` 收敛为 DeepSeek 单配置，设置页把其他 provider 强制迁回 DeepSeek，但没有留下决策记录，与 Decision-011（BYOM 多 provider）正面冲突。执行计划 DG-1 由用户拍板选 A。

**决策**：恢复 DeepSeek 默认 + `openai` / `ollama` / `lmstudio` / `openrouter` / `qwen` / `custom` 六个可选项；`modelsPath` 按 provider 解析（Ollama 走 `/api/tags`）；DeepSeek 专属 `thinking` / `reasoning_effort` 只对 DeepSeek 发送；本地 provider 不发 Authorization；旧配置按 baseUrl 推断 provider，不再强制回 DeepSeek。

**代价**：设置页与测试矩阵变大；每个 provider 的能力默认值保守，用户可在设置页覆盖（WP1-02），不做自动探测。

**落点**：`src/shared/ai.ts`、`src/main/services/AIService.ts`、`src/renderer/src/views/settings/AISection.vue`、`src/shared/__tests__/aiProviders.test.ts`、`e2e/ai-byom.spec.mjs`。

---

## 候选池（未排期，随时取用）

- 云同步（roadmap 候选）
- 多源音乐
- 多显示器壁纸
- 团队协作 / 共享
- 第三方接入
