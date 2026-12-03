# Frond · 组件规范（U 前缀）

> 2026-12-03 按当前代码重写。旧版「12 个 L 前缀组件 / `components/frond/`」描述的是
> 未落地的设计稿，仓库中不存在 `LButton`、`LCard`、`LAppShell` 等组件，已整体废弃。
>
> **唯一事实源**：`src/renderer/src/components/ui/`。新增 UI 原语先看这里有没有可复用件，
> 不要另起一套前缀或目录。

## 0. 总则

- 组件前缀统一 `U`，单文件 PascalCase：`UButton.vue`、`UModal.vue`。
- 颜色、圆角、阴影、动效只取 `tokens.css` 的 Tailwind 语义类（`bg-surface-*`、`text-fg-*`、
  `border-line-*`、`shadow-*`）或 `var(--*)`；禁止写死主题色（规则见 `DESIGN_TOKENS.md`）。
- 受控组件统一 `modelValue` + `update:modelValue`；不要在内部私存一份与父级脱节的副本。
- 浮层类组件统一 `Teleport to="body"`，遮罩点击用 `composedPath()` 判定内外点，
  不能只靠 `@click.self`（遮罩子 div 会让 `.self` 永不命中）。
- 模态/抽屉必须处理 Esc、焦点陷阱与焦点归还；尊重 `prefers-reduced-motion`。
- 交互较复杂的原语已有行为测试（`components/ui/__tests__/` 下 12 个测试文件，覆盖
  Checkbox / Drawer / Dropdown / Input / Modal / OptionPills / RadioGroup / Slider /
  Switch / Tabs / Textarea 与下拉定位）；**不是每个组件都有测试**，新增或改交互时补。

## 1. 组件清单

### 动作与菜单

| 组件 | 主要 props | 事件 / 插槽 | 说明 |
| --- | --- | --- | --- |
| `UButton` | `variant: primary/secondary/ghost/danger`、`size: sm/md/lg`、`type`、`disabled`、`loading`、`block` | `click`；默认插槽 | 全站按钮唯一入口；loading 时禁用并显示 spinner |
| `UDropdown` | `items: MenuItem[]`、`align: start/end`、`side: bottom/top`、`label` | `select(id)`；默认插槽 = 触发器 | 自带 `aria-haspopup/expanded`、视口翻转、外点/Esc 关闭、方向键导航；`divider: true` 的项渲染分隔线 |
| `UTooltip` | `content`、`position: top/bottom/left/right`、`disabled` | 默认插槽 | 仅补充说明，不承载必须点击的内容 |

### 表单与选择

| 组件 | 主要 props | 事件 / 插槽 | 说明 |
| --- | --- | --- | --- |
| `UInput` | `modelValue`、`type: text/password/number`、`placeholder`、`label`、`disabled`、`error`、`modelModifiers` | `update:modelValue`；`prefix` / `suffix` 插槽 | 通用输入；数字用 `v-model.number` |
| `UTextarea` | `modelValue`、`placeholder`、`label`、`disabled`、`error`、`rows`、`mono`、`resize: none/y` | `update:modelValue` | 多行文本；`mono` 用于代码/日志 |
| `USelect` | `modelValue`、`options: Option[]`、`disabled`、`placeholder`、`label` | `update:modelValue` | 原生 select 外观统一；选项含 `value/label/disabled?` |
| `UCheckbox` | `modelValue: boolean`、`label`、`disabled` | `update:modelValue` | 单布尔勾选 |
| `USwitch` | `modelValue: boolean`、`size: sm/md`、`disabled`、`label` | `update:modelValue` | 即时生效的开关；异步保存时由调用方禁用/回滚 |
| `USlider` | `modelValue`、`min/max/step`、`disabled`、`label`、`showValue`、`formatValue` | `update:modelValue` | 数值滑杆；格式化只影响展示 |
| `URadioGroup` | `modelValue`、`options: Option[]`、`disabled`、`label`、`direction: vertical/horizontal` | `update:modelValue` | 单选组 |
| `UOptionPills` | `modelValue`、`options: Option[]`、`variant: rect/pill`、`size`、`disabled`、`label` | `update:modelValue` | 分段选择/筛选胶囊 |
| `UProgress` | `value`、`variant: brand/success/danger`、`hint` | — | 进度条；`hint` 显示在条下方 |

### 反馈与空态

| 组件 | 主要 props | 事件 / 插槽 | 说明 |
| --- | --- | --- | --- |
| `UBadge` | `variant: brand/success/warning/danger/neutral`、`dot` | 默认插槽 | 状态徽标；`dot` 为前置圆点 |
| `UEmpty` | `title`、`description` | `icon` / `action` 插槽 | 空列表统一空态，不要各页手写 |
| `USkeleton` | `variant: line/circle/rect`、`w`、`h` | — | 加载骨架；`w/h` 传 Tailwind 类名 |
| `UToastProvider` | — | — | 挂在 AppShell 一次；业务用 `useToast()` 的 `success/error/info` |
| `UConfirmProvider` | — | — | 挂在 AppShell 一次；业务用 `useConfirm()` 的 Promise 式确认框 |

### 浮层与导航

| 组件 | 主要 props | 事件 / 插槽 | 说明 |
| --- | --- | --- | --- |
| `UModal` | `modelValue`、`title`、`size: sm/md/lg`、`closeOnOverlay`、`closeOnEsc` | `update:modelValue`；默认 / `footer` 插槽 | 居中模态；Teleport、焦点陷阱、Esc/外点关闭 |
| `UDrawer` | `modelValue`、`side: left/right`、`size: sm/md/lg`、`title`、`closeOnOverlay`、`closeOnEsc` | `update:modelValue`；默认插槽 | 侧滑抽屉；`md` 为 480px，窄窗 `max-width:92vw`；动画内建 |
| `UTabs` | `tabs: Tab[]`、`modelValue`、`variant: underline/segment`、`label` | `update:modelValue` | 页内标签页；`Tab` 含 `value/label` |

## 2. 业务组件放哪

- 只服务单一页面的组件放该页目录，例如 `views/pomodoro/components/TaskDetailDrawer.vue`。
- 跨两个以上页面复用、但仍带业务语义的组件放 `src/renderer/src/components/`，例如
  `AppIcon.vue`、`PermissionPanel.vue`、`TagInput.vue`、`MarkdownPreview.vue`。
- 纯视觉原语才进 `components/ui/`；不要为了「看起来统一」把业务弹窗塞进 UI 层。

## 3. 新增原语的检查表

1. 先搜 `components/ui/` 是否已有同能力组件；能扩展就扩展，不新建近义件。
2. props 用 `interface Props` + `withDefaults`；事件用 `defineEmits` 显式声明。
3. 受控值只走 `modelValue`，不要在组件内 `watch` 后私自改父级值。
4. 浮层：Teleport、`role="dialog"`、`aria-modal`、焦点陷阱、Esc、外点、焦点归还。
5. 列表/菜单：键盘可达（方向键/Enter/Esc），焦点可见环用 `shadow-ring-focus`。
6. 颜色只用 token；新增 token 先改 `styles/tokens.css` 并在 `DESIGN_TOKENS.md` 登记。
7. 在 `components/ui/__tests__/` 补行为测试（不是快照），至少覆盖开/关、键盘、受控回传；
   现有测试只覆盖交互较复杂的 12 个文件，别把「有测试」当全覆盖。
8. 跑 `pnpm typecheck && pnpm exec vitest run <相关测试>`；改公共原语再跑全量单测。

## 4. 已废弃 / 不存在

- `LButton` / `LInput` / `LCard` / `LModal` / `LToast` / `LTooltip` / `LSwitch` /
  `LSelect` / `LProgress` / `LNav` / `LTag` / `LAppShell`：**从未在当前仓库落地**，不要再引用。
- `src/renderer/src/components/frond/`：不存在。
- 截图编辑器时代的 `views/screenshot/*`、`PinPage.vue`：2026-09-23 已整体删除；
  截图采集与标注由上游 `electron-screenshots` 承担，不在本组件体系内。
