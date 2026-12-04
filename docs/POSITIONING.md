# Frond · 一句话定位

> **Frond 是一款常驻 macOS 与 Windows 工作流的轻量桌面工具集，让创作、专注与娱乐在同一片羽叶上自然生长。**

## Slogan

> **Tools that breathe with your day.**

呼应 frond（蕨类的羽叶）的概念——一根叶轴上整齐排着一列小叶，正如一条胶囊上排着一列命令与工具；工具又像呼吸一样自然地伴随用户的一天，克制、不打断、可感而不可见。

## 调性

- 极简专业风（Raycast / Linear 范式）
- macOS 优先发布（Windows/Linux 源码可构建，产品化验证后再评估官方分发）
- 本地优先（无账号、无云同步的 1.0）
- 开源项目（GitHub 公开发布）
- 多合一工具集（与 CleanShot / Bob / Ticky 同一象限，不替代 Raycast / Notion / Figma）

## 已实现的核心能力（2026-12 更新）

> 以下能力已在代码中实际落地，定位文档据此同步更新。

- ✅ **启动器**：Alt+Space 胶囊唤起（热唤起毫秒级，e2e 硬断言 <200ms，实测口径见 `docs/PERF_BASELINE.md`）、命令注册表（**现状是两套并行**：`shared/commands.ts` 静态清单 + `shared/commandRegistry.ts` 仅 3 个 provider，收敛见 `RAYCAST_PARITY_PLAN_V5.md` P-7）、⌘K 命令面板、25 个第一方内联页
- ✅ **插件系统**：BrowserView 运行时 + 声明式 List 协议 + 偏好设置 + 网络代理 + 插件中心（启停/更新/卸载）+ 热重载开发模式 + 第三方开发者 CLI（`pnpm plugin init/pack/publish`，2026-10）
- ✅ **AI 与上下文动作**：OpenAI 兼容 Chat（DeepSeek 默认，可切 OpenAI / Ollama / LM Studio / OpenRouter / 通义 / 自定义端点，本机端点免 Key）、流式响应 + Markdown + 停止；10 个内置动作覆盖文本 / 文件 / 图片 OCR / 网页 / 剪贴板 / 笔记 6 类上下文，结果可复制、存笔记、建提醒、插入笔记、继续问；MCP 工具注册进根搜索。**边界**：文件只带路径、网页只带标题 + URL、图片只走 OCR，无 Agent 工具环
- ✅ **截图与标注**：`electron-screenshots` 接管采集/标注（⌥⇧S），确定后落盘到截图库并触发 OCR 索引；截图库支持按图内文字/日期搜索 +「粘贴最近截图」。Intel (x64) 采集不可用（上游无预编译），截图库搜索不受影响
- ✅ **番茄钟**：三模式 + 任务 + 多项目 + 统计 + 专注护盾（应用屏蔽）
- ✅ **系统集成**：系统命令包（6 条）、窗口管理（12 动作）、Quicklinks（参数化）、剪贴板历史（持久化/回车粘贴/置顶）、片段文本扩展（触发词/动态占位符/富文本）、文件搜索（FTS5 增量索引，未就绪回退 mdfind / PowerShell）
- ✅ **快捷键体系**：主热键可配置、命令级全局热键、两段式直达

## 不做的事（1.0 范围内）

- ❌ **多语言**（1.0 仅中文）——**2026-09-20 复核维持不做，且是唯一维持项**（Decision-011 的明确例外）
- ❌ **移动端**（长期观望）
- ❌ **跑未改动的 Raycast 商店扩展**——不引入 Node worker 运行时；生态走自建远程索引分发（见 `RAYCAST_PARITY_PLAN_V5.md` P-3）
- ✅ **AI 平台化（2026-09-20 立项，Decision-011 推翻原「不做」）**：BYOM 多 provider 已恢复（DeepSeek 默认 + OpenAI / Ollama / LM Studio / OpenRouter / 通义 / 自定义；DG-1=A，2026-12-04）、MCP client 最小面（stdio）、Automations、Screen Awareness、上下文动作面板已落地。原「AI 深化融入模块」四候选已全部落地（OCR 识字问 AI / 笔记摘要 / 番茄钟日报 / 剪贴板加工），本期在其之上继续
- ✅ **账号与双向云同步（2026-09-20 立项，Decision-011）**：本地优先重述为「本地优先 + **可选**端到端加密同步」——默认关闭、显式开启、密钥不出本机、不得要求先登录
- ✅ **自定义主题（已联动启动器）**：用户主题文件 `userData/themes/*.json` 已可用（`main/modules/userThemes.ts`），主题派生的 12 个 `--launcher-*` 表面/文本键会进胶囊窗（`launcherThemeVars()`）；**强调色与几何不联动**，边界见 Decision-012；2026-12-04 v6 Raycast Atelier 起，内置视觉的红色只做品牌标点、交互色为蓝（覆盖 D5 单 System Blue）
- ✅ **Calendar 集成（2026-09-17 立项，完整对齐）**：原「不做」决策推翻。分期落地：系统日历只读（根搜索下一个会议）→ My Schedule → Create Event 写回 → 入会链接识别/自动入会。原本地假数据日历页由真实 EventKit 数据替代

## 商业化声明（2026-10-08）

**双轨：免费开源核心是常态，未来可能收钱的只有「可选托管服务」。**

- **核心免费**：启动器、插件系统、全部第一方模块——MIT 开源、无账号、无广告，**永不适配订阅墙**。这是产品的存在方式，不是早期策略。
- **现在不收费**：1.x 没有任何付费点，也没有商业化时间表。
- **未来可能收费的（且仅限）**：**可选托管服务**——端到端加密云同步（P-5 立项未开工，默认关闭、密钥不出本机）与插件托管分发（索引/包体/更新的官方托管）。形态对标 Alfred Powerpack 的一次性买断或按年托管费，**不做 AI Credits 式按量计价**（BYOM 带自己的 Key 是成本护城河也是产品立场）。
- **生态不抽成**：第三方插件经自建索引分发（`frond-plugin` CLI），Frond 不托管不抽成不审核准入——信任模型是声明制权限 + sha256 + 本地确认闸，不是平台准入。

## 参考对象（不是替代对象）

- **Raycast** — 它的"常驻 + 快捷键 + 命令面板"思路（启动器体验对标；AI 平台化自 2026-09-20 起同为对标面，见 Decision-011）
- **Linear** — 它的视觉克制与信息密度
- **CleanShot X** — 它的截图专业度
- **Things 3** — 它的"完成感"与动效节奏

## 定位变更记录

| 日期 | 变更 | 原因 |
| --- | --- | --- |
| 2026-09-06 | 移除"不做插件系统"，新增"已实现核心能力"章节 | 插件系统已完整实现（M3 + 增量批次） |
| 2026-09-06 | "不做 AI 能力"调整为"不做 AI 平台化"，保留基础 AI | AIService + AIChatPage 已实际实现基础 AI |
| 2026-09-06 | 云同步补充"WebDAV 中间路线评估中" | package.json 已含 webdav 依赖 |
| 2026-09-11 | 落地 WebDAV 云端整库加密备份（备份而非同步） | 迁移中心 · cloudBackup |
| 2026-09-11 | AI 定位由"仅基础保留"调整为"深化模块融合"；跨平台发布策略定为 macOS 优先 | 战略决策会（2026-09-11），详见 docs/ROADMAP.md |
| 2026-09-17 | 推翻"不做 Calendar 集成"→ 立项完整对齐；AI 融合四候选立项；轻量多设备同步立项（小数据 WebDAV） | Raycast 差距分析 V4（docs/RAYCAST_GAP_ANALYSIS_V4.md）+ 用户定位决策 |
| 2026-09-20 | 推翻"不做 AI 平台化"与"不做账号/云同步"→ P-4/P-5 立项；**多语言维持不做（唯一维持项）**；新增"不跑未改动 Raycast 商店扩展"；「本地优先」重述为「本地优先 + 可选端到端加密同步」；修三处与代码不符的自述（截图捕捉已下线、命令注册表实为两套、自定义主题已落地一半） | Decision-011 + 全仓差距盘点（docs/RAYCAST_PARITY_PLAN_V5.md §0） |
| 2026-09-23 | **项目改名 Leaf → Frond**（包名 / productName / appId / `frond://` 深链 / 插件命名空间 `com.frond.*` / `--frond-*` 全量跟着改，盘上旧数据由 `brandMigration` + migration 031 搬迁） | 旧名被占：npm `leaf` 是活跃的 WebGPU 3D 库、Mac App Store 有《Leaf - RSS 新闻阅读器》，公开后搜不到；Frond = 羽状复叶，一根叶轴排一列小叶 = 一条胶囊排一列命令，原有「叶/生长」叙事不用重写。查重实况见 8ba2116 与 HANDOFF §12 |
| 2026-10-08 | 新增「商业化声明」（免费开源核心 + 仅可选托管服务可能收费 + 生态不抽成）；修正三处与代码不符的自述（屏幕录制已于 2026-10-05 整体移除、内联页 21→25、热唤起数字对齐 PERF_BASELINE 口径） | 差距分析报告 3.5 拍板（docs/GAP_ANALYSIS_2026-10-07.md）+ README 现实对齐的延续 |
| 2026-12-03 | 截图能力从「捕捉已下线」改回「electron-screenshots 采集/标注在役」；文件搜索补 FTS5 索引事实；插件市场 UI 改述为插件中心；移除已下线的屏幕录制条目 | N7 文档逐篇复核（对照 `modules/screenshot.ts`、`modules/fileSearch.ts`、`PluginsCenterView.vue`） |
| 2026-12-04 | 视觉语言切到 Raycast Atelier（v6）：近黑蓝底、红色标点、Inter、键帽；设置页/启动器/插件中心激进重排；修复 `useDark()` 反向摘除 `html.dark` 导致 snippets 深色回亮 | 用户选定 Raycast + 全站重做（Decision-018） |
