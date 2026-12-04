# Frond · Design Tokens

> **唯一的视觉事实源**。所有组件、页面、模块都从这里取值，不允许在组件中写死主题颜色。
> 实现：`src/renderer/src/styles/tokens.css`；消费：`tailwind.config.js`（var 映射）+ 组件内 `var(--*)`。

---

## 0. v6 设计原则（2026-12-04 · Raycast Atelier）

用户从 <https://design.hagicode.com/zh-CN/> 选定 **Raycast**，覆盖全站、允许激进重排。
v6 用一段追加覆盖层替换 v1–v5 的视觉值，所有旧变量名保留。

| 原则 | 描述 |
| --- | --- |
| **近黑蓝底** | 页面底 `#07080a`（不是纯黑），卡片 `#101111`，高一级表面 `#1b1c1e` |
| **红色做品牌标点** | Dark Raycast Red `#ff6363` 只用于 Logo、选中条、危险；Light 用 accent `#d30000` 驱动环形进度与模式 CTA |
| **红蓝分工** | Light 按 DESIGN.md 用 red accent `#d30000`；Dark 红 `#ff6363` 做标点、蓝 `#55b3ff` 做交互；Light 的蓝只保留 info `#138af2` |
| **Inter 基线** | Inter Variable；正文 weight 500 为基线，正字距 `+0.012em` |
| **物理深度** | 多层内外阴影（`--shadow-panel/float/key`）+ 白色低透明度 hairline |
| **键帽材质** | `--keycap-*` 独立渐变 + 多层阴影，只用于键盘提示，不滥用 |
| **亮色是 DESIGN.md 派生 light** | 亮色用 `#fff7f7/#f5eded/#1d1515/#d30000` 的同源派生暖白，不再自造近白蓝调 |

**对比度基线（WCAG）**：正文/次级文本 ≥ 4.5:1（AA）；muted 仅限提示性内容 ≥ 3:1；
按钮文字对品牌底按 UI 组件 3:1 标准。

---

## 1. 品牌色（v6）

| Token | 亮色 | 暗色 | 用途 |
| --- | --- | --- | --- |
| `--brand-500` | `#d30000` | `#55b3ff` | Light 用 DESIGN.md accent 红；Dark 用交互蓝 |
| `--brand-600` | `#b00000` | `#7cc5ff` | Light hover / 品牌文本 |
| `--brand-700` | `#8f0000` | `#9bd4ff` | active |
| `--text-brand` | `#d30000`（暖白底 AA） | `#8dccff`（深底 AA） | 品牌文本 / 链接 |
| `--ray-red` | `#d30000` | `#ff6363` | 品牌标点 |
| `--ray-red-strong` | `#b00000` | `#e5484d` | 危险 / 强调 |
| `--ray-red-text` | `#b00000` | `#ff8b8b` | 红底上的可读文本 |
| `--ray-blue` | `#138af2` | `#55b3ff` | 固定信息蓝（不随红 accent 偏色） |
| `--ray-green` | `#006b4f` | `#5fc992` | 成功 / 在线 |
| `--ray-yellow` | `#b45309` | `#ffbc33` | 警告 |

## 2. 语义层（Surface / Line / FG / Glass）

| 语义 | 亮色 | 暗色 | 用途 |
| --- | --- | --- | --- |
| `--surface-0` | `#fff7f7` | `#07080a` | 应用画布 / 页面底 |
| `--surface-1` | `#f5eded` | `#101111` | 面板 / 卡片 |
| `--surface-2` | `#ede6e6` | `#1b1c1e` | 浮起卡片 / 输入底 |
| `--surface-3` | `#fff7f7` | `#242528` | 模态 / Popover（同底靠描边浮起） |
| `--surface-hover/active` | `rgba(29,21,21,.05/.09)` | 白 6% / 10% | 悬停 / 按压 |
| `--surface-inverse` | `#1d1515` | `#f9f9f9` | 反色面（主 CTA / HUD） |
| `--border-subtle/default/strong` | `rgba(29,21,21,.08/.14/.24)` | 白 6% / 10% / 16% | hairline 描边 |
| `--text-primary` | `#1d1515` | `#f9f9f9` | 标题 / 正文 |
| `--text-secondary` | `#4f4444` | `#cecece` | 次级 |
| `--text-tertiary` | `#716a6a` | `#9c9c9d` | 辅助 |
| `--text-muted` | `#8c8181` | `#8a8b8e` | 仅提示性内容 |
| `--text-danger/success` | `#b00000` / `#006b4f` | `#ff8b8b` / `#5fc992` | 语义文本 |
| `--glass-bg / -bg-strong` | `rgba(255,247,247,.72/.9)` | `rgba(16,17,17,.74)` / `rgba(24,25,27,.9)` | 毛玻璃材质 |

## 3. 形状、字体与动效

- **字体**：`'Inter Variable', Inter, -apple-system, …`；mono `'GeistMono', 'SF Mono', ui-monospace, …`
- **字距**：`html { letter-spacing: 0.012em }`；标题用负字距 `-0.02em` 压紧
- **圆角**：`--radius-sm 6px`（按钮/键帽）、`md 10px`（输入/小卡）、`lg 14px`（卡片/面板）、`xl 20px`（大浮层）
- **阴影**：`--shadow-panel`（卡片）、`--shadow-float`（模态/浮层）、`--shadow-key`（键帽/主 CTA）
- **键帽**：`--keycap-bg / border / text` + `--shadow-key`，共享类 `.keycap`
- **动效**：`instant 40ms / fast 80ms / normal 160ms / slow 280ms / spring 360ms cubic-bezier(0.16,1,0.3,1)`
- **hover 语义**：优先透明度 / 边框变化，不做简单换色；主 CTA hover 用透明度而非换品牌色

## 4. 组件约定（v6）

| 组件 | 约定 |
| --- | --- |
| 主按钮 | 通用页用反色胶囊：`bg-surface-inverse` + `text-inverse` + `--shadow-key`；模块模式 CTA（Pomodoro）可直接用 accent 实心 |
| 次按钮 | hairline 描边 + `surface-1`，hover 提亮边框 |
| 输入 | `surface-0` 底 + 内高光；焦点 `--shadow-ring-focus`（Light 红 / Dark 蓝） |
| 卡片 | `surface-1` 半透明 + hairline + `--shadow-panel` |
| 模态 | `surface-1` + `--shadow-float` + `lg/xl` 圆角 |
| 选中项 | 红色 2px 左标条 + 极淡红底 + 红色 28% 描边；不用整行高饱和红 |
| 徽标 | 默认中性 hairline 胶囊；只有状态/品牌含义才用彩色 |
| 设置导航 | 248px 左栏；选中项红色左标条，图标同步转红 |

## 5. 模块命名空间

| 命名空间 | 范围 | 约定 |
| --- | --- | --- |
| `--pomo-*` | 番茄钟 | Light 模式色收进暖色域（work=红 `#d30000` / short=绿 / long=琥珀），Dark 仍走提亮蓝；局部表面跟随 v6 |
| `--shot-*` | 截图覆盖层 | **恒定深色**（悬浮在任意截图内容之上），不随主题切换 |
| `--launcher-*` | 启动器胶囊 | v6 表面/文本/选中底；`--launcher-bg` 默认不透明，玻璃档由 `--frond-capsule-bg` 覆盖 |
| `--keycap-*` | 键帽 | 只用于 `kbd` / 快捷键提示，不用于普通按钮 |

**保留字面量的唯一合法场景**：画布绘制（`ctx.fillStyle`）、导出到图片的内容（macOS 红绿灯、
CodeScreenshot 渐变背景、标注调色板、语法高亮主题）、纯数据色（项目色、标记色）、
恒定深色面板上的白系透明度（`rgba(255,255,255,.1)` hover 等）。

## 6. 主题机制（三态 · 跟随系统为默认）

- `light / dark / auto`，持久化在主进程 `PreferencesDataStore`（默认 **auto** = 跟随系统）
- 生效方式：`html.dark` 类 + `data-theme`；Tailwind `darkMode: 'class'`
- 组件读明暗统一用 `useAppDark()`（`src/renderer/src/composables/useAppDark.ts`）：
  只读 `useTheme` + `usePreferredDark`，**不再用 VueUse `useDark()`**——后者会按系统外观反向重设
  `html.dark`，用户显式选深色时会把深色摘掉（snippets 编辑器曾整页回亮）
- 切换动画：`useTheme` 在切换瞬间给 `html` 加 `.theme-anim`（320ms 后移除；尊重 `prefers-reduced-motion`），初始化时不动画
- 多窗口一致：主进程广播 `onThemeChanged`；窗口启动底色 `resolveWindowBackground()` 解析三态并与 `--surface-0` 对齐
- 语义色全部走 var → **禁止新增 `dark:` 前缀的硬编码色对**，配对亮暗值写在 tokens.css

## 7. 强制规则

1. 新代码颜色一律用 token（Tailwind 语义类 `surface-*/line-*/fg-*/brand-*` 或 `var(--*)`）
2. 禁止在组件中写死主题颜色（stylelint `color-no-hex` 会拦；内容色按第 5 节豁免）
3. 文本对比度必须达标（见基线）；`--text-muted` 不用于正文
4. Dark 红色 `#ff6363` 只做标点；Light accent 用 `#d30000`；通用主按钮 = 反色胶囊
5. 新增/修改语义 token 必须同步 `src/shared/themeSchema.ts` 与 `themeSchema.test.ts`

## 8. 历史

- v1：Indigo `#4F46E5` + Sunset Orange，zinc 灰
- v2：Raycast/Linear 风（深色优先、描边划界、玻璃拟态）
- v2.5/v3：浅色画布压暗 + 多层柔影（对「线条感」的修补）
- v4：macOS Native 全面重设计 —— 科技蓝、冷调中性、SF 字体栈、hairline + 柔影双轨
- v5：玻璃阶梯 + 暗色 muted 对比度修补；D5（2026-09-30）曾让 Raycast 红退役、收敛为单一 System Blue
- **v6（当前，2026-12-04）**：Raycast Atelier 全站重做 —— 深色近黑蓝底；亮色取 DESIGN.md 派生 light 暖白（`#fff7f7/#d30000`）；Inter、键帽与多层阴影；
  **有意覆盖 D5**：Light 用 red accent，Dark 红做品牌标点、蓝继续负责交互

## 主题 Schema（#12，2026-09-19）

对标 Vicinae 主题文件（`extra/themes/*.toml`）的 core/accent/语义子表结构，Phase 1 已落地 `src/shared/themeSchema.ts`：

- **ThemeDefinition**：`core`（bg/fg/accent 三元组）+ 四张语义子表（surface / border / text / glass），值 1:1 提取自 tokens.css 语义层（由 `themeSchema.test.ts` 不变量测试守护同步）
- **运行时视觉仍由 tokens.css 承载**（静态 CSS 无 FOUC）；schema 是数据层，不注入样式
- **模块命名空间（pomo-* / shot-* / launcher-*）不在 schema**：模块私有令牌；v6 起 Light 启动器交互色随 accent 转红，Dark 保持蓝色

### 用户主题文件（Phase 2，已落地 2026-09-19）

- **放哪**：`userData/themes/*.json`（设置页 →「主题文件」→「打开主题目录」）
- **格式**：`{ name, appearance: 'light'|'dark', core: { bg, fg, accent } }`，可选 `id` 与四张语义子表逐键覆盖
- **派生**：未显式给出的语义键由 core 三元组算出；`text-brand` 按 WCAG 对比度把 accent 往 fg 方向拉；
  `text-danger` / `text-success` 这类不可派生项继承同 appearance 的内置主题
- **生效方式**：注入 `:root,:root.dark,html.dark{…}` 覆盖样式；选「内置」即摘除节点
- **fail-closed**：任何字段非法整份拒绝并在设置页指名报出；颜色值走白名单正则

### 胶囊联动（Phase 2.1，2026-09-20 · Decision-012）

`src/shared/themeFile.ts` 的 `launcherThemeVars()` 由 `core.bg` / `core.fg` 派生 12 个
`--launcher-*` 键（底色 / 悬浮层 / 弹层 / 描边 / hairline / 四级文本 / 选中底 / hover / input 底）。

- **深浅看亮度不看 `appearance` 字符串**
- **只发一整套或干脆不发**：`core` 无法数值化时返回空表，胶囊整套继续走 tokens.css
- **不联动**：强调色系、几何、阴影、模糊
- **判据是键集合**：`themeFile.test.ts` 逐键点名，并断言每个键在 tokens.css 真存在
