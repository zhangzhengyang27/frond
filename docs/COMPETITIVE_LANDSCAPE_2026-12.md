# Frond 竞品与开源生态调研（2026-12）

> 调研日期：2026-12-04
> 范围：Raycast、Alfred、uTools、PowerToys Command Palette、Wox、Flow Launcher、Vicinae、Tinycast、ASYAR、SuperCmd、Sol、Espanso、Rubick、ZTools
> 口径：功能以官方 changelog / docs / GitHub README 为准；GitHub star 数为 2026-12-04 通过 GitHub API 读取；未做统一硬件上的手测跑分，性能数字只作方向参考。
> AI 功能落地：见 `docs/AI_FEATURES_PRD_2026-12.md`（Context Actions、意图路由、记忆/RAG、Agent 的分阶段 PRD）。

这份报告**不再重复** `docs/GAP_ANALYSIS_2026-10-07.md` 里的 Raycast parity 基础清单。它只回答三个问题：

1. 2026 Q4 竞品把战场推到了哪里？
2. Frond 已经有什么、真正缺什么？
3. 下一批功能应该押什么，哪些看起来热闹但不值得做？

---

## 0. 结论先行

1. **通用启动器已经商品化。** 应用启动、文件搜索、剪贴板、计算器、窗口管理、快捷链接，Raycast、uTools、PowerToys、Wox、Flow Launcher 都能做。Frond 再补一个“更快的搜索框”，很难形成记忆点。
2. **2026 的竞争焦点是“任务完成层”**：AI 能调用工具、跨应用执行、定时运行；用户选中文字/文件/网页后，能就地处理，而不是先打开一个聊天窗口。Raycast 2.3 的 Agent + Projects + Automations、uTools v8 的 AI 生成插件 + 定时任务、ASYAR 的 Agent + MCP，都是同一方向。
3. **Frond 的真实资产不是“又一个启动器”，而是“中文优先 + 本地优先 + 插件 SDK + 专注/片段/剪贴板”这套组合。** 尤其是已有的 React 视图 SDK、`@raycast/api` 兼容子集、WebDAV AES-256-GCM 同步、21 个内置插件，这些不应该推倒重来。
4. **最值得补的三层能力**：
   - **Context Actions（选中即办）**：把“选中文字/文件/图片/URL”变成可执行动作面板；
   - **Local Agent + Workspace（本地 Agent + 工作区）**：让 AI 有范围、有记忆、能调用 Frond 命令与 MCP 工具；
   - **Ecosystem Flywheel（生态飞轮）**：Raycast 配置导入 + 兼容层补齐 + 官方索引运营。
5. **平台底座是前置条件**：Windows 正式版、全局热键可靠性、内存/启动性能。否则上面三层能力没有足够大的用户面。建议定位为：
   **“中文开发者的本地 AI 工作台：一个快捷键，搜到、选中、办完。”**

---

## 1. 2026 市场变化

### 1.1 从“搜索框”到“任务完成层”

Raycast 2026-09 的 2.3 版本把 AI Chat 重构成 Agent：可以拆计划、调用扩展、写并运行代码、检查结果、失败重试，需要用户决策时暂停并继续；同时引入 Projects（项目记忆 + 工作目录）和 Automations（定时运行提示词）。2026-11 的 2.14 又加了 Browser Use：AI 可以操作浏览器标签、填表、读取书签和历史。[1][2][3]

这说明头部产品不再比“搜索结果多快”，而是比**谁能把任务做完**。

### 1.2 Raycast 兼容成为新的获客入口

Vicinae、Tinycast、SuperCmd 这三个开源项目，都把“运行 Raycast 扩展 / 导入 Raycast 配置”作为核心卖点：

- Vicinae：React/TypeScript 扩展，内置商店，支持从 Raycast Store 一键安装兼容扩展；10.8k stars。[4][5]
- Tinycast：原生 SwiftUI/AppKit，宣称低于 100MB 内存，支持运行 Raycast 扩展、导入 `.rayconfig`；10.2k stars。[6][7]
- SuperCmd：Electron + React，提供 `@raycast/api` / `@raycast/utils` 兼容 shim，支持语音、TTS、记忆、笔记、24 种窗口布局；3.2k stars。[8]

这验证了一件事：**“兼容 Raycast 生态”是比“再建一个插件生态”更快的冷启动方式**。但完整兼容是长期维护陷阱，后面会讲怎么切。

### 1.3 原生、轻量重新成为卖点

- Wox 2.5.1（2026-12）主打跨平台原生 GPU 渲染，官方口径日常约 150MB 内存，27.7k stars。[9]
- Tinycast 主打无 Electron、低于 100MB、SwiftUI 原生渲染。[6]
- Ainto 用 Swift + Rust，主打“没有 WebView、没有 Electron”。[10]
- Raycast 2.6 也专门优化了内存：主进程约降 50%，扩展进程启动内存约降 30%。[11]

Frond 当前 README 的实测是 **约 729 MiB / 7 进程**，冷启动 674ms。功能密度很高，但“重”会成为口碑短板。[12]

### 1.4 中文市场：超级面板 + 插件生成 + 定时任务

uTools v8.0.0（2026-10-13）做了三件很关键的事：

- **AI 生成插件应用**：自然语言描述，直接生成一个可安装的插件；
- **定时任务 API**：插件可以创建、查询、删除自己的定时任务；
- 底层升级到 Electron 34 / Chromium 132，并新增截图、插件本地数据目录、临时目录等 API。[13]

uTools 的“超级面板”仍然是中文用户最认可的设计：选中文字/文件/图片后按鼠标中键，根据内容类型推荐翻译、OCR、复制路径、打开文件夹等动作。[14] 这和 Frond 已有的划词 AI 是同一块地，但 Frond 目前只做到“文本 → AI 四动作”，还没做到“任意上下文 → 任意动作”。

### 1.5 文本扩展仍在深化，但不再是主战场

Espanso 2.3 继续强化 forms、动态变量、shell、日期、emoji、包管理；它证明“片段/模板”是长期需求，但单点工具很难支撑一个工作台。[15]

Frond 已经有触发词扩展、动态占位符、`{{param}}` 表单、Espanso 导入，这一块基础比多数竞品好；下一步应该做**应用级排除/敏感场景保护、粘贴变换、社区片段包**，而不是重做编辑器。

---

## 2. 竞品地图

### 2.1 闭源标杆

| 产品 | 平台 / 模式 | 2026 关键能力 | 对 Frond 的含义 |
| --- | --- | --- | --- |
| **Raycast** | macOS / Windows / iOS，闭源，免费 + 订阅 | AI Agent、Projects、Automations、Browser Use、MCP、Notes、Focus、数千款扩展、Cloud Sync、Teams | 体验与生态天花板；不要正面拼“扩展数量”，要拼本地/中文/开源 |
| **Alfred 6** | macOS，闭源，Powerpack | 原生 Alfred UI workflow 工具包、230+ 自动化任务、Query History、剪贴板、可选 BYOK AI | 证明“原生 UI + 工作流”仍有强付费用户；Frond 的插件 UI 可以更大胆 |
| **uTools v8** | Windows / macOS / Linux，闭源，免费 + 会员 | 3000+ 插件、超级面板、AI 生成插件、插件定时任务、云同步、团队 | 中文市场最直接对手；超级面板和插件生成是必须回应的能力 |

### 2.2 开源项目

> Star 数为 2026-12-04 GitHub API 读数；License 仅用于竞品研究，不代表可直接复用代码。

| 项目 | 技术栈 | Stars | License | 最值得学的一点 |
| --- | --- | ---: | --- | --- |
| **PowerToys Command Palette** | C# / WinUI | 141.8k | MIT | Windows 系统级集成：WinGet、服务、注册表、远程桌面、Extension Gallery、Dock |
| **Wox** | 原生 / GPU 渲染 | 27.7k | GPL-3.0 | 跨平台原生 + 150MB 内存 + 笔记/截图/AI/窗口布局的“全家桶” |
| **Flow Launcher** | C# / .NET | 16.2k | MIT | Windows 插件市场 200+，用 Everything 做极速文件搜索 |
| **Espanso** | Rust | 14.9k | GPL-3.0 | 文本扩展的深度：forms、变量、shell、日期、emoji、包 |
| **Vicinae** | 原生 + React/TS 扩展 | 10.8k | GPL-3.0 | Raycast 扩展兼容 + 自己的扩展商店；跨平台 |
| **Tinycast** | SwiftUI / AppKit | 10.2k | AGPL-3.0（站点标注） | 无 Electron、<100MB、原生渲染 Raycast 扩展、`.rayconfig` 导入 |
| **Rubick** | Electron / TS | 10.1k | MIT | npm 式插件安装 + WebDAV 同步；但 2026-01 后基本停更，说明“生态运营”比“插件机制”难 |
| **ZTools** | Electron / TS | 4.2k | MIT | uTools 的开源实现，2025-12 创建、2026-12 仍活跃，中文开发者对开源替代有需求 |
| **SuperCmd** | Electron + React + Swift | 3.2k | MIT | Raycast API 兼容 shim、语音/TTS/记忆、24 种窗口布局 |
| **Sol** | 原生 macOS | 3.2k | MIT | 极简、无 AI、剪贴板/窗口/emoji/笔记/快捷链接，证明“轻”本身是卖点 |
| **ASYAR** | Tauri v2 + Rust + Svelte | 1.1k | GPL-3.0 | AI Agent + 工具调用 + MCP 自动导入 + iframe 扩展权限 + 静默 AI 命令 |
| **Ainto** | Swift + Rust | 30 | GPL-3.0 | 极早期，但“原生 + 开源 + 无遥测”的定位值得关注 |

### 2.3 各自值得学的一件事

- **Raycast**：把 AI 做成“能用工具的手”，而不是聊天框；Browser Use 把上下文从“选中文本”扩展到“浏览器里的任务”。
- **Alfred 6**：原生 UI 工具包 + 230 个自动化任务，说明高级用户愿意为“可组合性”付费。
- **uTools**：超级面板按内容类型推荐动作；AI 生成插件把“写插件”降到自然语言。
- **PowerToys**：Windows 系统能力（WinGet、服务、注册表）是最深的护城河；免费是降维打击。
- **Wox / Tinycast**：性能是可被用户直接感知的差异化，不是 benchmark 自嗨。
- **Vicinae / SuperCmd / Tinycast**：Raycast 兼容是冷启动捷径，但要控制兼容范围。
- **ASYAR**：扩展 iframe 隔离 + 权限声明 + Agent 工具审批，是“能执行”的前提。
- **Espanso**：片段不是“文本替换”，而是“带表单和脚本的微型工作流”。

### 2.4 威胁排序

| 时间 | 威胁 | 原因 |
| --- | --- | --- |
| 短期 | **uTools** | 中文用户心智、超级面板、3000+ 插件、AI 生成插件；Frond 的中文优先会被直接对比 |
| 短期 | **Raycast Windows** | 2026-08 结束 Beta，2.14 已有 Browser Use；品牌、AI、扩展商店三件套 |
| 短期 | **PowerToys Command Palette** | 免费、系统级、Extension Gallery、Dock；Windows 用户“没必要再装一个启动器” |
| 中期 | **Wox / Tinycast / Vicinae** | 原生轻量 + Raycast 兼容；对“Electron 重、插件少”的批评最致命 |
| 中长期 | **ASYAR** | Agent + MCP + 权限模型，如果社区起量，会抢“本地 AI 工作台”叙事 |

---

## 3. Frond 现状盘点

### 3.1 已经具备的能力

| 层 | 现状 |
| --- | --- |
| 启动器 | 25 个内联页；拼音/首字母/容错模糊匹配；命令级热键；两段式 chords；最近使用/收藏 |
| 插件 | 21 个内置插件；BrowserView 沙箱；声明式 List；React 视图 SDK；`@raycast/api` 兼容子集；devServer 热重载；静态 + 远程索引；sha256 校验；插件定时任务 |
| AI | BYOM 流式聊天（OpenAI 兼容 / DeepSeek / 通义 / Ollama）；MCP 工具进根搜索；屏幕上下文；划词 AI 四动作；AI 会话 |
| 个人信息 | 笔记、提醒、日历、剪贴板四类历史 + OCR/二维码、文件索引（FTS5）、浏览器标签搜索（macOS）、菜单栏项搜索、窗口管理、词典、回收站 |
| 专注 | 番茄钟三模式、任务/项目、统计热力图、白噪音、专注护盾、迷你悬浮窗 |
| 片段 | 多文件夹、触发词扩展、动态占位符、`{{param}}` 表单、Espanso 导入 |
| 同步 | WebDAV 同步/备份；AES-256-GCM；冲突报告 |
| 平台 | macOS 主支持；Windows/Linux 源码可构建，无官方安装包 |

### 3.2 真正的缺口

不是“功能数量不够”，而是**能力之间没有连成一条任务链**。

| 缺口 | 现状 | 为什么重要 |
| --- | --- | --- |
| **上下文动作层** | 应用内已部分实现：`AIActionPanel.vue` 覆盖文本 / 文件 / 图片 OCR / 网页 / 剪贴板 / 笔记 6 类上下文与 10 个动作（2026-12-04 注）；仍缺系统级文件 / URL / 图片捕获、真实正文提取、插件上下文动作 | uTools 超级面板、Raycast 选中文本动作都证明这是高频入口；也是插件生态最自然的扩展点 |
| **Agent 执行环** | MCP 工具只进根搜索；AI 不能规划、调用多个工具、检查结果、失败重试 | 竞品已从“问答”进入“完成任务”；没有工具环，AI 永远停在聊天 |
| **Workspace / 记忆** | 只有 AI 会话；没有项目级记忆、工作目录、范围化搜索 | Raycast Projects 证明“同一项目的上下文”能显著降低重复解释 |
| **事件型自动化** | 有 cron 和插件定时任务；没有“剪贴板变化 / 文件变化 / 应用启动 / URL / 热键”触发 | 定时任务只能覆盖“按时发生”的事，覆盖不了“发生了就处理” |
| **生态运营** | 21 个内置插件；`curated-index` 仍靠 PR；没有官方索引站、评分、验证发布者、权限变更提示 | 插件机制已有，缺的是让外部作者愿意来、用户敢安装 |
| **Raycast 迁移** | 有 Espanso 导入；没有 `.rayconfig` 导入 | 竞品都在用“迁移”抢用户；这是最低成本的获客功能之一 |
| **Windows 正式版** | 无官方安装包；本次 `pnpm dev` 在 Windows 上 `Alt+Space` 注册失败 | 没有 Windows 正式版，就放弃了最大的桌面用户池 |
| **性能** | README 基线 729MiB / 7 进程；冷启动 674ms | 竞品把 100–150MB 当卖点；Electron 重是 Frond 最大的口碑风险 |
| **语义检索** | 文件名 FTS5、内容搜索、命令模糊匹配；没有跨笔记/片段/剪贴板的语义搜索 | 本地 AI 工作台最自然的差异化：“我记得大概意思，但记不住关键词” |
| **语音 / 浏览器上下文 / 菜单栏插件** | 浏览器只有标签搜索；菜单栏只有“搜索菜单项”；没有插件常驻菜单栏；没有语音输入 | 竞品在扩“输入方式”和“常驻入口”，Frond 仍是键盘 + 胶囊 |

---

## 4. 机会清单

评分说明：用户价值、差异化、成本均为 1–5；成本越高数字越大；“优先级”是建议，不是承诺。

| # | 机会 | 竞品信号 | 用户价值 | 成本 | 差异化 | 优先级 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | **Context Actions（选中即办）**：文本/文件/图片/URL/剪贴板统一动作面板 | uTools 超级面板；Raycast 选中文本；ASYAR 静默 AI | 5 | 3 | 5 | **P0** |
| 2 | **Raycast `.rayconfig` 导入 + 兼容层 1.0** | Vicinae/Tinycast/SuperCmd 都靠这个获客 | 4 | 3 | 5 | **P0/P1** |
| 3 | **Windows 正式版 + 热键可靠性** | Raycast Windows 2.0 GA；PowerToys 免费；Wox 原生 | 5 | 5 | 4 | **P0** |
| 4 | **Workspace + AI 记忆** | Raycast Projects；uTools 云同步 | 5 | 3 | 4 | **P1** |
| 5 | **Local Agent + 双向 MCP** | Raycast 2.3 Agent；ASYAR Agent/MCP | 5 | 5 | 5 | **P1** |
| 6 | **事件型自动化** | Raycast Automations；uTools v8 定时任务 | 4 | 3 | 4 | **P1** |
| 7 | **官方扩展索引 + 验证发布者** | Raycast Store/uTools 3000+/Flow 200+ | 4 | 4 | 4 | **P1** |
| 8 | **原地 AI 改写（不打开聊天）** | Raycast Output Behavior；ASYAR Silent AI | 4 | 3 | 4 | **P1** |
| 9 | **片段应用级排除 + 粘贴变换 + 片段包** | Espanso/TextExpander | 3 | 2 | 3 | **P2** |
| 10 | **本地语义搜索**（笔记/片段/剪贴板/文件） | 本地 AI 工作台趋势 | 4 | 4 | 5 | **P2** |
| 11 | **中文语音输入/听写** | Raycast Dictation；SuperCmd；uTools 语音 | 3 | 5 | 4 | **P2** |
| 12 | **团队共享片段/快捷链接** | Raycast Teams；uTools 团队 | 2 | 4 | 2 | **P3** |

---

## 5. 三个战略赌注

### 5.1 赌注 A：Context Actions（选中即办）

**一句话**：任何应用里选中文字、文件、图片或 URL，按一个键，出现“针对这个对象能做什么”的动作面板；AI 只是其中一类动作。

**为什么现在做**

- uTools 超级面板是中文用户最买账的交互；Raycast 把“选中文本 → AI 命令”做成标准；ASYAR 已经做到“静默 AI 命令”。[13][16]
- Frond 已有 `selectionCapture`、`aiAsk` 四动作、命令注册表、插件 SDK 和权限系统；这是**最接近现有架构、复用度最高**的新入口。
- 插件 SDK 目前缺 `getSelectedText`，补上后第三方插件可以贡献“翻译、润色、存笔记、加提醒、生成二维码、发送到飞书”等动作，生态自然长出来。

**范围建议**

| 上下文 | 内置动作（首批） | 插件可贡献 |
| --- | --- | --- |
| 选中文本 | 解释、翻译、总结、改写、润色、复制为 Markdown、存为笔记、创建提醒、搜索网页 | 任意文本动作 |
| 文件/文件夹 | 打开、在资源管理器/Finder 中显示、复制路径、压缩、OCR（图片）、发给 AI | 任意文件动作 |
| 图片 | OCR、二维码识别、复制、保存、发给 AI 视觉模型 | 任意图片动作 |
| URL | 打开、预览、总结网页、存为快捷链接、加入 AI 对话 | 任意 URL 动作 |
| 剪贴板条目 | 粘贴、粘贴为纯文本、转换格式、固定/取消固定、删除 | 任意剪贴板动作 |

**关键产品决策**

- 默认热键不要抢 `Alt+Space`；Windows 上提供 `Ctrl+Space` / `Alt+Shift+Space` 备选，并在设置里做冲突检测。
- 动作面板必须**键盘优先**：↑↓ 选择、↵ 执行、⌘K 展开更多、Esc 关闭。
- AI 动作显示“会发送什么、发给哪个模型”；默认只发送选中的片段，不自动带上整篇文档。
- 原地改写要有 diff 预览和撤销；不要静默替换用户文本。
- 插件动作在 manifest 里声明 `contextTypes` 和所需权限；安装/更新时展示权限差异。

**验收标准**

1. 在 Chrome、Word/WPS、VS Code、飞书文档中选中文本，热键到面板可见 < 100ms。
2. 首批不少于 10 个内置动作；插件动作按上下文类型过滤。
3. 原地改写支持预览、取消、撤销；不污染剪贴板历史。
4. 敏感应用（密码管理器、终端、游戏）默认不触发表单/改写。
5. `getSelectedText` 对插件可用，且不通过模拟复制污染剪贴板。

**指标**：周活跃用户中 ≥30% 使用过 Context Actions；动作执行完成率 ≥70%；面板打开 p95 <100ms。

---

### 5.2 赌注 B：Local Agent + Workspace

**一句话**：AI 不只会回答，还能在用户授权范围内调用 Frond 的搜索、笔记、日历、片段、插件和 MCP 工具，按步骤完成任务；每个任务有范围、有记忆、有审批、有记录。

**为什么现在做**

- Raycast 2.3 已经把 Agent 作为核心：计划、调用扩展、执行代码、失败重试、需要时暂停询问；Projects 提供项目记忆和工作目录。[2]
- ASYAR 把 Agent、MCP、工具调用、权限隔离放在一起，说明“本地 Agent”不是概念，而是可落地的产品结构。[17]
- Frond 已有最好的原材料：统一命令注册表、插件动作、MCP 客户端、SQLite、本地模型、权限系统。缺的是一个**工具协议 + 执行器 + 审批 UI + 记忆层**。

**建议拆成两步**

**B1：Workspace（先让 AI 有范围）**

- 工作区 = 名称 + 可选工作目录 + 固定命令/快捷链接 + 关联笔记 + 默认模型 + 记忆。
- 启动器可以按工作区过滤结果；AI Chat 默认只读取当前工作区允许的上下文。
- 记忆分“事实/偏好/项目决策”，每条可查看、编辑、删除；写入前给确认，不做静默记忆。
- 与现有 Pomodoro Project 区分：Pomodoro 的“项目”是任务归类，Workspace 是工作上下文，不复用同一个概念。

**B2：Agent（再让 AI 能执行）**

- 工具注册表：把 `CommandEntry`、插件动作、MCP 工具统一成 `ToolSpec`，标注 `readOnly` / `needsConfirm` / `danger` / JSON Schema。
- 执行器：计划 → 调用工具 → 观察结果 → 失败重试/换路径 → 需要时暂停询问 → 继续。
- 审批：读操作可自动；写操作（创建/修改/删除/发消息/运行脚本）默认逐次确认；危险操作二次确认。
- 追踪：每次任务保存步骤、工具、参数、结果、耗时；用户可导出/删除。
- 首个 killer use case 建议做 **Daily Brief**：日历 + 提醒 + 笔记 + 专注统计 → 今日计划；晚上生成复盘并写回笔记。它复用现有数据，不需要外部账号，最能体现“本地工作台”。

**验收标准**

1. 一个任务至少能连续调用 3 个工具，失败后能重试或改路径。
2. 写操作 100% 经过审批；拒绝后任务可继续或安全终止。
3. 支持 Ollama 本地模型；无工具调用能力的模型降级为普通聊天。
4. 任务记录可查看、导出、删除；不默认上传任何上下文。
5. 工作区切换后，搜索与 AI 上下文范围随之变化。

**指标**：Agent 任务完成率 ≥50%（无需人工重试）；写操作审批通过率、拒绝原因、平均步骤数；Workspace 用户的 D30 留存。

---

### 5.3 赌注 C：Ecosystem Flywheel

**一句话**：用 Raycast 迁移和兼容层解决“冷启动没有插件”，用官方索引和验证发布者解决“用户不敢装”。

**为什么现在做**

- 竞品已经证明：Vicinae、Tinycast、SuperCmd 都靠 Raycast 兼容获得第一批用户；Tinycast 和 Vicinae 都到 10k stars。[4][6][8]
- Frond 不是从零开始：已有 React SDK、`@raycast/api` 兼容子集、远程索引、sha256 校验、插件定时任务。缺的是**兼容缺口 + 迁移入口 + 运营层**。

**三层动作**

1. **Raycast `.rayconfig` 导入（获客）**
   - 支持 snippets、quicklinks、hotkeys、aliases、favorites，先做 dry-run 预览和冲突报告。
   - 不做“全量导入”承诺；先覆盖高频配置，失败项明确列出。
   - 这是比“再写一篇对比文章”更有效的迁移路径。

2. **兼容层 1.0（供给）**
   - 补齐文档里明确列出的缺口：`getSelectedText`、部分 `Action`、`List.Section.actions`、`Detail` 富组件、`Form.Tags`、`Alert.enableInput`。
   - 用 20 个常用开源 Raycast 扩展做兼容测试集，按“可用/降级/不可用”标注。
   - 不做“全量 Raycast Store 克隆”；优先作者 opt-in 或开源许可明确的扩展，避免版权/商店条款风险。

3. **官方索引 + 验证发布者（信任）**
   - 现在 `curated-index.json` 靠 PR，适合早期，不适合规模化。
   - 建一个静态索引站：搜索、分类、截图、安装量、更新时间、权限清单、兼容性标记。
   - 发布者验证 + 包签名/哈希 + 更新时权限 diff；不追求“商店审核”，但要让用户看懂“这个插件能做什么”。
   - 插件 SDK 增加 **menu bar commands** 与 **background refresh**，否则天气、股票、GitHub 通知、Spotify 这类常驻插件做不了。

**验收标准**

1. `.rayconfig` 导入有 dry-run、冲突报告、可撤销；高频配置导入成功率 ≥80%。
2. 兼容测试集 20 个扩展中，≥12 个“可用”，其余明确降级原因。
3. 官方索引支持搜索/分类/版本/权限/兼容标记；安装包 sha256 全部可校验。
4. 外部插件在 6 个月达到 50 个；≥20% 的月活用户安装至少一个外部插件。

---

### 5.4 前置底座：Windows 正式版 + 性能

这不是“功能”，但决定上面三件事能不能成立。

**Windows 正式版**

- 官方安装包、自动更新、代码签名、崩溃收集开关、卸载清理。
- 全局热键：`Alt+Space` 在 Windows 上会被系统窗口菜单占用；本次启动已实际遇到注册失败。默认改用 `Ctrl+Space` 或 `Alt+Shift+Space`，并提供低层键盘钩子 fallback。
- 系统集成：前台应用/窗口标题、窗口管理、文件索引、文本扩展、截图/OCR、托盘、开机启动。
- 用 Windows 10/11 真机做 e2e；不要只靠源码可构建。

**性能预算**

- 先设“ idle 内存降低 30%”的目标，再评估能否到 400MB 以内；不要直接承诺 150MB。
- 重点：懒加载 BrowserView、复用隐藏窗口、插件进程回收、文件索引/AI 计算移出主进程、关闭不必要的后台轮询。
- 指标：热键 p95 <80ms、冷启动 <500ms、空闲内存 <400MB、崩溃自由会话 >99.5%。

---

## 6. 建议路线图

### Phase 0（0–6 周）：把入口做顺

| 交付 | 验收 |
| --- | --- |
| Windows 热键修复 + 安装包 beta | Win10/11 可安装、可自启、热键冲突可诊断 |
| Context Actions MVP（文本 + 文件 + URL） | 10 个内置动作；插件可注册 1 类动作；面板 <100ms |
| 原地 AI 改写（预览/撤销） | 在 3 个常用应用可用；不污染剪贴板 |
| 片段应用级排除 + 粘贴为纯文本 | 密码管理器/终端默认不触发；设置可覆盖 |

### Phase 1（6–12 周）：把“范围”和“迁移”做出来

| 交付 | 验收 |
| --- | --- |
| Workspace + 记忆 | 工作区切换影响搜索/AI 上下文；记忆可编辑/删除 |
| Raycast `.rayconfig` 导入 | dry-run、冲突报告、可撤销；高频配置 ≥80% |
| 兼容层 1.0 | 20 个扩展测试集；≥12 个可用 |
| 官方索引站 MVP | 搜索/分类/权限/兼容标记；sha256 校验 |

### Phase 2（12–24 周）：把“执行”做出来

| 交付 | 验收 |
| --- | --- |
| Agent 只读工具 + Daily Brief | 连续 3 工具、可暂停/恢复；本地 Ollama 可用 |
| Agent 写工具 + 审批/追踪 | 写操作 100% 审批；任务记录可导出 |
| 事件型自动化 | 剪贴板/文件/应用启动/URL 触发；可视化或 YAML 编排 |
| 本地语义搜索 beta | 笔记/片段/剪贴板/文件跨库搜索；完全本地 |
| 双向 MCP | Frond 作为 MCP Server 暴露只读搜索；外部 Agent 可接入 |

> 语音、团队共享、浏览器扩展放到 Phase 3；不要在核心任务链没闭合前铺开。

---

## 7. 指标

**北极星指标**：每周“完成的动作/任务”数，而不是搜索次数。
搜索次数只能说明用户找了东西；完成动作才说明 Frond 替代了别的工具。

| 维度 | 指标 |
| --- | --- |
| 激活 | 首次安装后 60 秒内完成一个动作；首日完成 ≥3 个动作 |
| 留存 | D7 / D30；Workspace 用户 vs 非 Workspace 用户 |
| 上下文 | Context Actions 使用率；动作完成率；面板 p95 |
| Agent | 任务完成率、平均步骤、重试率、审批拒绝率 |
| 生态 | 外部插件数、安装率、更新率、插件崩溃率 |
| 性能 | 热键 p95、冷启动、空闲内存、崩溃自由会话 |
| 同步 | 冲突率、恢复成功率、跨设备日活 |

---

## 8. 不建议做

1. **不要现在重写成 Tauri/Rust 原生。** Frond 的插件运行时、React SDK、21 个内置插件都在 Electron 上；重写会把已有生态清零。先做内存优化和进程治理。
2. **不要做“全量 Raycast Store 克隆”。** 兼容 20–50 个高频扩展、做好迁移和权限，比维护一个不完整的运行时更划算。
3. **不要把 AI Chat 做成首页。** Raycast 的强项是“动作”，不是聊天；Frond 应该让 AI 藏在动作和任务后面。
4. **不要继续堆词典、颜色、二维码这类单点工具。** 它们已经被系统/浏览器/插件覆盖；除非能进入 Context Actions 或自动化链路。
5. **不要先做团队和移动端。** 个人工作流没闭环前，团队功能只会增加权限、同步、协作复杂度。
6. **不要做没有沙箱/审核的“AI 生成插件”。** uTools 能做是因为有插件运行时和审核；Frond 如果做，建议只生成声明式 List/Form，生成后强制权限审查，不执行任意代码。

---

## 9. 三个需要拍板的问题

1. **主用户是谁？**
   建议先锁定“中文开发者 / 技术型知识工作者”，再向泛办公扩展。这个人群对本地模型、MCP、脚本、插件容忍度高，也最愿意为“可控”买单。

2. **Windows 是 2027 目标还是现在？**
   建议现在就做。Raycast Windows 已 GA、PowerToys 免费、Wox 原生；再晚，Windows 用户的心智会被占完。

3. **Raycast 兼容做到什么程度？**
   建议“配置迁移 + 20–50 个高频扩展兼容 + 作者 opt-in”，不做全量运行时。这样既能获客，又不会被上游 API 拖死。

---

## 10. 参考来源

1. Raycast Windows Changelog，v2.14（2026-11-25）：https://www.raycast.com/changelog/windows
2. Raycast v2.3 AI Agent / Projects / Automations（2026-09-11）：https://www.raycast.com/changelog/windows/2
3. Raycast 2.14 Browser Use 说明：https://www.raycast.com/changelog/windows
4. Vicinae 官网：https://www.vicinae.com/
5. Vicinae 扩展安装与 Raycast 兼容：https://docs.vicinae.com/install-extensions
6. Tinycast 官网：https://tinycast.dev/
7. Tinycast GitHub：https://github.com/abue-ammar/tinycast
8. SuperCmd GitHub：https://github.com/SuperCmdLabs/SuperCmd
9. Wox 官网：https://www.woxlauncher.com/ ；GitHub：https://github.com/Wox-launcher/Wox
10. Ainto：https://ainto.app/
11. Raycast 2.6 内存优化：https://www.raycast.com/changelog
12. Frond README（本地）：`README.md`
13. uTools v8.0.0 更新日志（2026-10-13）：https://www.u-tools.cn/changelog/
14. uTools 超级面板介绍（第三方，2026-06）：https://segmentfault.com/a/1190000047870261
15. Espanso Matches 文档：https://espanso.org/docs/matches/basics
16. Alfred 6：https://www.alfredapp.com/v6/
17. ASYAR GitHub：https://github.com/Xoshbin/asyar
18. PowerToys Command Palette 文档：https://learn.microsoft.com/windows/powertoys/command-palette/overview
19. Flow Launcher：https://www.flowlauncher.com/
20. Rubick GitHub：https://github.com/rubickCenter/rubick
21. ZTools GitHub：https://github.com/ztoolscenter/ztools
22. Sol GitHub：https://github.com/ospfranco/sol
23. Frond 插件协议：`docs/PLUGIN_DEVELOPMENT.md`
24. Frond 现有差距分析：`docs/GAP_ANALYSIS_2026-10-07.md`

---

### 调研局限

- 未做同一台 Windows/macOS 机器上的统一性能跑分；内存/启动数字来自各项目官方口径，不能直接横向排名。
- Raycast/uTools 的插件数量、商店页面数为动态数据，本文只用于判断量级。
- “Raycast 兼容”涉及上游商店条款、扩展作者许可与商标使用，落地前需要单独做法务/合规评估。
- 用户访谈和留存数据缺失；本文的机会排序是基于竞品信号与 Frond 现有架构的判断，建议用 2 周做 5–8 个目标用户访谈后再定 P0。
