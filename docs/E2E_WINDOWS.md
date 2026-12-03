# Frond · E2E Windows 全量清单（N11 收口）

> 2026-12-03 · Windows 10 22H2（19045）· Electron 38.5 · Frond v0.3.0 · 分支 `main`
>
> 收口后结果：**126 tests = 118 passed / 0 failed / 8 skipped / 0 did not run**（6.2 分钟，1 worker）。
> 收口前基线：127 tests = 103 passed / 12 failed / 8 skipped / 4 did not run。

## 1. 收口结果

| 项 | 收口前 | 收口后 |
| --- | --- | --- |
| 用例总数 | 127 | 126（market 5 条 UI 用例改为 4 条 IPC 契约用例） |
| passed | 103 | **118** |
| failed | 12 | **0** |
| skipped | 8 | 8（预期平台差异） |
| did not run | 4 | **0** |

全量命令：`pnpm exec playwright test --reporter=list`。完整输出：`%TEMP%\frond-e2e-full-after.log`。

## 2. 12 条失败的处理

| 原失败 | 根因 | 处理 | 验证 |
| --- | --- | --- | --- |
| `market-index.spec.mjs` 5 条 | `e43c99a` 已移除设置页「插件市场」区块（市场入口归插件中心独立弹窗），旧 spec 仍在找已不存在的 DOM | 改写为 4 条 IPC 契约用例：打包索引可读、http 拒绝、https 落库且拉取失败不清空、清空 URL；不再驱动已退役 UI | 4/4 |
| `mcp-tool-search.spec.mjs` ① + `mcp.spec.mjs` 1–3 | Windows 的 `process.execPath` 形如 `C:\Program Files\nodejs\node.exe`，`mcp/store.ts` 的 `command.includes(' ')` 一律拒收 | 含空格时先用 `existsSync` + `statSync().isFile()` 判断是否为真实可执行文件；存在则放行，`node fixture.js` 整串仍拒收；补 2 条单测（含空格真文件放行、目录/不存在仍拒） | `mcp` + `mcp-tool-search` 8/8，含原 4 条 did not run |
| `capsule-position-memory.spec.mjs` 2 | Windows 程序化 `setBounds` 只发 `move`、不发 `moved`；`onLauncherMoved` 只监听 `'moved'`，位置记忆不落库 | `launcher/window.ts` 同时监听 `'move'` 与 `'moved'`，共用 400ms debounce；`animating` / `lastPlacedRect` 守卫保持不变 | 2/2 |
| `modal-overlay-close.spec.mjs` UDrawer | 外点后固定等 500ms 太紧；实际 2s 内抽屉确实关闭 | 改为 `await expect(page.locator('.drawer-header')).toBeHidden({ timeout: 5000 })`，不再用固定 sleep 抢时序 | 4/4 |
| `onboarding-permissions.spec.mjs` 2 | 非 darwin 的 `screenRecording` 是 `unsupported`（设计如此，不显示「打开设置」）；spec 把「非 granted」当「未授权」 | 增加 `unsupported` 分支：断言整行没有任何按钮；只有 `denied` 才要求 settings 按钮 | 3/3 |

## 3. 跳过 8 条（预期平台差异）

| spec / 用例 | 条数 | 跳过原因 |
| --- | --- | --- |
| `capsule-actions.spec.mjs`（119 / 145 / 169 / 209 / 259） | 5 | macOS 专属快捷键（⌘⌫ / ⌘⇧K / ⌘⇧F），`isMac` 守卫 |
| `file-index-catchup.spec.mjs`（75）、`file-index.spec.mjs`（96 / 139） | 3 | macOS FSEvents 文件索引链路，`isMac` 守卫 |

这 8 条是显式平台跳过，不是失败；Windows 上不追平 macOS 的 FSEvents / 快捷键语义。

## 4. 收口后的门禁

- `pnpm typecheck`：node + web 通过。
- `pnpm test`：**226 文件 / 1535 通过 + 6 skipped + 2 todo（1543）**。
- `pnpm lint`：**0 error / 1120 warning**。
- `pnpm build`：通过。
- 全量 e2e：**118 passed / 0 failed / 8 skipped**（Windows，6.2 分钟）。
- Windows 日常快速门禁仍可用 `pnpm test:e2e:smoke`（12/12）；全量已可作为发布前回归，唯一非绿是 8 条显式平台跳过。

## 5. 复现命令

```powershell
cd F:\publish\frond
pnpm build
pnpm exec playwright test --reporter=list
# 本次收口的重点单文件
pnpm exec playwright test e2e/mcp.spec.mjs e2e/mcp-tool-search.spec.mjs --reporter=list
pnpm exec playwright test e2e/capsule-position-memory.spec.mjs --reporter=list
pnpm exec playwright test e2e/modal-overlay-close.spec.mjs e2e/onboarding-permissions.spec.mjs --reporter=list
pnpm exec playwright test e2e/market-index.spec.mjs --reporter=list
```

失败现场仍按 Playwright 默认落在 `test-results/<spec>-<title>-electron/{error-context.md,trace.zip}`。
