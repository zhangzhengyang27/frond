# Frond · E2E Windows 全量红清单（N11）

> 2026-12-03 · Windows 10 22H2（19045）· Electron 38.5 · Frond v0.3.0 · 分支 `main` @ `759528d`
>
> 命令：`pnpm exec playwright test --reporter=list`（1 worker，9.1 分钟）
>
> 结果：**127 tests = 103 passed / 12 failed / 8 skipped / 4 did not run**，覆盖 `e2e/` 下 41 个 spec。
> 本文只记录 Windows 上的红与跳过，不把「预期平台差异」混进产品缺陷。

## 1. 失败 12 条

| # | spec / 用例 | 现象 | 归因 | 类型 |
| --- | --- | --- | --- | --- |
| 1–5 | `market-index.spec.mjs` 全部 5 条 | 找不到「插件市场」区块与「远程索引」输入框；后 4 条因页面/上下文被关而级联超时 | `e43c99a` 已把设置页「启动器」里的插件市场整段移除（250 行），市场入口迁到插件中心独立弹窗；spec 未跟着改 | 过期 spec（跨平台都会红） |
| 6 | `mcp-tool-search.spec.mjs` ① | `beforeAll` 的 `mcpSetServers` 返回 `rejected: [{reason:'command 只能是可执行文件本身，参数放 args'}]` | Windows 的 `process.execPath` 形如 `C:\Program Files\nodejs\node.exe`，含空格；`mcp/store.ts:95` 用 `command.includes(' ')` 一律拒收 | **Windows 真 bug** |
| 7 | `mcp.spec.mjs` 1 | 保存配置时 `saved.rejected` 非空，后续连接/工具行全不出现 | 同上 | Windows 真 bug |
| 8 | `mcp.spec.mjs` 2 | `已连接 · 2 个工具` 不可见 | 上一条的级联；配置根本没保存成功 | 级联 |
| 9 | `mcp.spec.mjs` 3 | 停止按钮找不到；后续断言页面已关闭 | 同上 | 级联 |
| 10 | `capsule-position-memory.spec.mjs` 2 | `setBounds` 到 `workArea+40/+30` 后隐藏再唤起，回到居中 `585,156`，不是移动后的矩形 | Windows 上程序化 `setBounds` 只发 `move` 不发 `moved`；`onLauncherMoved` 只监听 `'moved'`（`launcher/window.ts:115`），debounce 从未启动 | Windows 行为差异 / 测试保真度（真实鼠标拖拽是否发 `moved` 未在无头环境验证） |
| 11 | `modal-overlay-close.spec.mjs` UDrawer | 外点后 500ms 仍能测到 `.drawer-header` 宽度 479 | 单独复跑稳定失败；把等待从 600ms 放到 2s 后 header / overlay / dialog 全部消失。功能会关，500ms 断言在 Windows 上太紧（动画 + 异步 store 关闭） | 测试时序（非产品回归） |
| 12 | `onboarding-permissions.spec.mjs` 2 | `screenRecording` 行没有 `[data-perm-action="settings"]` | 非 darwin 一律 `state:'unsupported'`、`canRequest:false`（`ipc/permissions.ts:88`）；`PermissionPanel.vue:119` 对 unsupported 有意不显示「打开设置」。spec 的 else 分支把「非 granted」当成「未授权」 | 测试平台假设（UI 行为正确） |

## 2. 跳过 8 条（预期平台差异，不是红）

| spec / 用例 | 条数 | 跳过原因 |
| --- | --- | --- |
| `capsule-actions.spec.mjs`（119 / 145 / 169 / 209 / 259） | 5 | macOS 专属快捷键（⌘⌫ / ⌘⇧K / ⌘⇧F），`isMac` 守卫 |
| `file-index-catchup.spec.mjs`（75）、`file-index.spec.mjs`（96 / 139） | 3 | macOS FSEvents 文件索引链路，`isMac` 守卫 |

这 8 条不应计入 Windows 红；若要在 Windows CI 上跑全量，应保留显式 skip 与理由，而不是让它们变成失败。

## 3. did not run 4 条

`mcp-tool-search.spec.mjs` ②–⑤ 全部未执行：`beforeAll` 在 `mcp-tool-search.spec.mjs:152` 因 MCP 配置被拒而失败，Playwright 中止该文件后续用例。

它们不是独立缺陷；修掉 MCP 空格路径校验后会一起恢复，预计该文件 5/5 可跑。

## 4. 根因分组与处置建议

### P0 · MCP Windows 路径空格（真 bug，影响产品可用性）

**证据**

- `src/main/services/mcp/store.ts:95`：
  `if (/[\n\r]/.test(command) || command.includes(' '))` → 拒收。
- 注释称「我们不开 shell」，因此含空格的可执行文件路径本身并不构成注入风险；当前规则把合法路径与「把参数塞进 command」一起误杀。
- e2e 用 `process.execPath` 配置夹具服务器；Windows 下该路径必然含空格，macOS 下通常不含，所以历史只在 Windows 红。

**建议修法（不要直接删空格检查）**

1. 含空格时先用 `existsSync(command)` 判断整个字符串是否是真实存在的可执行文件；存在则放行。
2. 不存在且含空格 → 维持原拒绝理由（保留 `mcp.spec.mjs` 第 3 条对 `node fixture.js` 整串的负向断言）。
3. 换行仍无条件拒绝。
4. 补单测：临时目录建一个带空格的可执行路径应通过；`node fixture.js` 整串仍被拒。
5. 复跑：`pnpm exec playwright test e2e/mcp.spec.mjs e2e/mcp-tool-search.spec.mjs --reporter=list`，预期 8 条全绿（含当前 4 条 did not run）。

### P1 · UDrawer 外点用例时序（测试问题，非产品 bug）

- 产品路径正常：单独复跑时，外点后 2s 内抽屉确实关闭（`drawer-header` / overlay / dialog 全消失）；`TaskDetailDrawer` 的 close 链路本身通。
- 现有断言是「点击后固定等 500ms 再量宽度」，Windows 上动画 + store 异步关闭超过这个窗口。
- 建议改成 `await expect(page.locator('.drawer-header')).toBeHidden()` 或 `expect.poll`，不要用固定 sleep。

### P1 · onboarding 屏幕录制断言（测试平台假设）

- Windows 没有 TCC 屏幕录制授权，`state` 为 `unsupported` 是设计行为；此状态不显示「打开设置」也正确。
- 建议 spec 增加分支：`state === 'unsupported'` 时断言「没有任何按钮」并结束；只有 `denied` 才要求 settings 按钮。
- 或者在 Windows 上显式 skip，但分支断言更能保留 macOS 覆盖。

### P2 · capsule 位置记忆（Windows 行为差异，先确认产品口径）

- 实测 Windows `setBounds` 事件计数：`move=1 / moved=0 / resize=0`。
- `onLauncherMoved` 只挂 `'moved'`，所以程序化改 bounds 不会落库；真实用户拖拽是否触发 `'moved'` 需要用真机/可交互环境确认。
- 若产品要求「任何方式改过位置都记住」，把监听改为 `'move'`（保留 400ms debounce、`animating` 与 `lastPlacedRect` 守卫）；若只要求「用户拖拽才记住」，则应把 e2e 改成真实拖拽模拟，而不是 `setBounds`。
- 这是 N11 里唯一需要产品决策的一条。

### P2 · market-index 5 条（过期 spec）

- `e43c99a` 明确移除设置页插件市场区块，市场入口在插件中心独立弹窗；spec 仍在找旧 DOM。
- 处置二选一：
  - 若插件中心市场仍是受支持功能：把 5 条迁到插件中心弹窗的选择器与入口；
  - 若市场入口已完全由插件中心承接且不再需要这组回归：删除 `market-index.spec.mjs`，在提交信息里注明由插件中心 spec 接管。
- 不要只改选择器让它们「碰巧变绿」；先确认市场功能归属。

## 5. Windows 门禁建议

- 日常/CI 继续用 `pnpm test:e2e:smoke`（12/12）作为 Windows 必过门禁。
- 全量 e2e 在 Windows 上暂记为 **103/127 已知基线**；修完 P0 + P1 后目标为 109/127（12 红中消掉 MCP 4 + UDrawer 1 + onboarding 1 = 6），剩余 market 5 + capsule 1 待决策；若删除/改写 market 5 条，再按新用例总数重算分母。
- 修完后重跑并更新本表；不要把 `skipped` / `did not run` 算进失败数。

## 6. 复现命令

```powershell
cd F:\publish\frond
pnpm build
pnpm exec playwright test --reporter=list
# 单文件
pnpm exec playwright test e2e/mcp.spec.mjs e2e/mcp-tool-search.spec.mjs --reporter=list
pnpm exec playwright test e2e/capsule-position-memory.spec.mjs --reporter=list
pnpm exec playwright test e2e/modal-overlay-close.spec.mjs --reporter=list
pnpm exec playwright test e2e/onboarding-permissions.spec.mjs --reporter=list
```

失败现场在 `test-results/<spec>-<title>-electron/{error-context.md,trace.zip}`；全量输出在 `%TEMP%\frond-e2e-full.log`。
