# Frond · 文档索引

> 只索引**活文档**（与代码同步的真理源）。历史决策、阶段完结记录、竞品与调研稿全部在 [`archive/`](./archive/)，仅作追溯用，不代表现状。

## 核对规则

「最后核对」表示**有人对着代码/真机逐条看过**的日期，不是文件最后修改时间。

- `2026-12-03` 标记的条目在本轮（换机交接批）做过事实核对，含改动。
- `待核` 表示本轮没逐条看；不盖章，避免「全都核对过」的假象。
- 文档被改但没核对内容时，把日期留空并写 `待核`——诚实比漂亮重要。

## 产品与路线

| 文档 | 内容 | 最后核对 |
| --- | --- | --- |
| [POSITIONING.md](./POSITIONING.md) | 一句话定位、调性、不做的事、定位变更记录 | 2026-12-03（截图/文件搜索/插件中心事实对齐） |
| [ROADMAP.md](./ROADMAP.md) | 战略决策记录（AI / 生态 / 跨平台 / 文档）与里程碑 | 2026-12-03（版本行 / 决策追加） |
| [RELEASE.md](./RELEASE.md) | 发布清单：一次性配置、每次发版流程、secrets | 2026-12-03（与 ci/release workflow 对照；修签名自动切换与 preflight 透传） |
| [NEXT_TASKS.md](./NEXT_TASKS.md) | 剩余任务与换机交接（2026-12-03 基线） | 2026-12-03 |

> 注意：**没有 `DEPLOY.md`**，发布相关内容都在 `RELEASE.md`。

## 架构与工程

| 文档 | 内容 | 最后核对 |
| --- | --- | --- |
| [IA_V2.md](./IA_V2.md) | 信息架构「门 + 家」模型（唯一真理源） | 2026-12-03（侧边栏 / ⌘ 数字与 `modules.ts` 对齐） |
| [ROUTING.md](./ROUTING.md) | 路由约定 | 2026-12-03（路由表 / 入口页抽核；`/launcher` 重定向、`/plugins-center` 补入） |
| [SHORTCUTS.md](./SHORTCUTS.md) | 快捷键体系 | 2026-12-03（删录屏段、模块跳转改 ⌘1/⌘3） |
| [DB_SCHEMA.md](./DB_SCHEMA.md) | SQLite 表结构与前缀规则 | 2026-12-03（`rec_` 表历史调用方注明；登记 035 `launcher_link_previews`） |
| [MIGRATIONS.md](./MIGRATIONS.md) | 数据迁移机制（schema + data migration） | 2026-12-03（版本史补到 035；v3 删除、3 个子步、§5 缺陷现状） |
| [COMPONENTS.md](./COMPONENTS.md) | 组件规范 | 2026-12-03（按 `components/ui` 的 U 前缀组件重写；旧 L 前缀稿作废） |
| [DESIGN_TOKENS.md](./DESIGN_TOKENS.md) | 设计 token | 2026-12-03（暗色 surface-0/1/2/3 与 text-muted 对齐 `tokens.css`） |
| [THEME_AND_VOICE.md](./THEME_AND_VOICE.md) | 主题与文案语调 | 2026-12-03（IPC 契约改指 `shared/ipc/core.ts`、胶囊观感档改指 `useCapsuleAppearance`） |
| [DECISIONS.md](./DECISIONS.md) | ADR-lite 决策记录（持续追加） | 2026-12-03（去重 + 追加收口批） |
| [E2E_WINDOWS.md](./E2E_WINDOWS.md) | Windows 全量 e2e 清单、归因与收口记录 | 2026-12-03（126 条实跑，0 failed / 8 skipped） |
| [SIGNING_MAC.md](./SIGNING_MAC.md) | macOS 签名公证细节 | 2026-12-03（build 资产已齐、preflight/SHA256SUMS/latest-mac 已接；仍缺证书） |

## 插件系统

| 文档 | 内容 | 最后核对 |
| --- | --- | --- |
| [PLUGIN_DEVELOPMENT.md](./PLUGIN_DEVELOPMENT.md) | 插件协议全集（运行模型 / API / 安全红线） | 2026-12-03（抽核 dev 模式通道 / preload 绑定 / 市场字段与 sha256；修章节编号） |
| [PLUGIN_QA_CHECKLIST.md](./PLUGIN_QA_CHECKLIST.md) | 内置插件真机验证清单（D2 内功） | 待核 |
| [../PLUGIN_DEV.md](../PLUGIN_DEV.md) | 10 分钟上手速览（仓库根目录） | 待核 |
| [../example-plugin/](../example-plugin/) | 插件模板（最小可运行：清单 + 运行页 + API 类型声明） | 待核 |

## 相关

- [PROJECT_DOSSIER_2026-12-02.md](./PROJECT_DOSSIER_2026-12-02.md)：项目全貌（架构 / 能力矩阵 / 成熟度 / 风险），
  本轮增量见其「附录 B」。
- [BUGS.md](./BUGS.md)：缺陷账本（B 编号），已销账的条目保留供追溯。
