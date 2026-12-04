# Frond · 发布清单（Release Checklist）

发布链路：`.github/workflows/release.yml`（tag `v*` 触发，macOS + Windows 构建 + GitHub Release 上传；
跨平台决策 DG-2=B/DG-6=B，见 workflow 内 matrix 注释）。
CI 门禁：`.github/workflows/ci.yml`（lint / typecheck / 三平台单测 / e2e smoke）。

> **一句话现状（2026-12-04）**：发布目标 `zhangzhengyang27/frond`；DG-6=B 未签名 beta——
> macOS dmg/zip 双架构 + Windows x64 NSIS 安装包，均不签名、关闭应用内自动更新，
> Release 附带 `SHA256SUMS`。签名/公证等 Apple 开发者账号到位后再切回。
>
> **已发布资产（v0.3.0）**：
> `frond-desktop-0.3.0-arm64.dmg`、`frond-desktop-0.3.0-x64.dmg`、
> `Frond-0.3.0-arm64-mac.zip`、`Frond-0.3.0-mac.zip`、
> `frond-desktop-0.3.0-setup.exe`（Windows x64，131,170,499 bytes）、
> `latest-mac.yml`、`latest.yml`、`SHA256SUMS`。
> Windows 安装包已于 2026-12-04 在空目录 + 空 userData 下安装启动验证；
> 并在 GitHub Actions `windows-latest` 干净 runner 上复验（workflow `Windows Install Smoke`，
> run 47308591931）：下载公开资产 → SHA256 校验 → 静默安装 → 空 userData 启动（7 个进程、`frond.db` 创建）
> → 静默卸载，PASS。干净机器可复跑 `pwsh -File scripts/verify-windows-install.ps1 -Installer <setup.exe>`。
> 仍未做真实代码签名，SmartScreen 交互式弹窗需有签名证书后再复核。

## 发布前自检（P-3.6）

```bash
pnpm run release:preflight              # 只报告，永远 exit 0（本地随手看）
pnpm run release:preflight -- --strict  # 有 blocking 项则 exit 1（release.yml 的构建 job 已接）
pnpm run release:preflight -- --target-only  # 只印生效的发布目标
```

判定本体是 `scripts/lib/releasePreflight.mjs`（纯函数 + `scripts/__tests__/releasePreflight.test.ts` 11 条），
两档**不能混**：

| 档 | 项 | 为什么 |
| --- | --- | --- |
| blocking | `electron-builder.yml` 的 publish 变回旧占位仓库（回归绊网） | 自动更新会去查一个不存在的仓库，而 `electron-builder` 本身是绿的 |
| blocking | `package.json` 版本不是 `x.y.z` / 与触发 tag 不一致 | 更新通道按版本号比大小，方向猜错就是永久卡在旧版 |
| blocking | 没有 `GH_TOKEN` / `GITHUB_TOKEN` | 产物只能躺在 CI 缓存里 |
| warning | 未签名（无 `CSC_LINK`） | 现阶段刻意如此（D2），但必须写进发布说明 |
| warning | 已签名但未公证 | 差 `APPLE_ID` / `APPLE_TEAM_ID` / `APPLE_APP_SPECIFIC_PASSWORD` |

未签名产物在用户侧的真实表现：首次打开报「已损坏 / 无法验证开发者」，要右键 → 打开；
Gatekeeper 更严的版本连右键都不给。DG-6=B 期间**应用内自动更新一律走手动兜底**：
macOS 打包产物 codesign 探测失败、Windows 打包产物直接判定 manual 模式——检查 =
GitHub releases/latest 比版本，「打开下载页」引导手动安装（`AutoUpdateService` +
`autoUpdateManual.ts`）。macOS 真签名后自动恢复 electron-updater 正道。

## 一次性配置（首次发布前）

1. **建远端仓库** ✅ 已完成（2026-09-24）
   仓库：`https://github.com/zhangzhengyang27/frond`（origin，main 已推送）。

2. **替换 publish 占位** ✅ 已完成（2026-09-24）
   三处已换 `zhangzhengyang27/frond`：`electron-builder.yml` 的 `publish.owner / publish.repo`、
   `dev-app-update.yml`（本地 `electron-vite` 预览态的更新源）、
   `src/main/services/AutoUpdateService.ts` 头注释。
   preflight 的占位 blocking 已消失；`scripts/lib/releasePreflight.mjs` 的
   `PLACEHOLDER_PUBLISH` 保留作回归绊网。

3. **配置签名 secrets**（macOS 签名公证；不做则 mac 产物未签名，用户需右键打开）
   | Secret | 说明 |
   | --- | --- |
   | `APPLE_ID` | Apple ID 邮箱 |
   | `APPLE_APP_SPECIFIC_PASSWORD` | appleid.apple.com → App-Specific Passwords |
   | `APPLE_TEAM_ID` | 10 位 Team ID |
   | `MAC_CSC_LINK` | Developer ID Application 证书 .p12（base64） |
   | `MAC_CSC_KEY_PASSWORD` | .p12 导出密码 |

   本地生成 .p12：
   ```bash
   security export -t cert -k "keychain login" -f pkcs12 -P "$PASS" \
     -o cert.p12 "Developer ID Application: Your Name (TEAMID)"
   base64 -i cert.p12 | pbcopy
   ```
   证书细节见 `docs/SIGNING_MAC.md`。**这五项到位即补齐「只差证书」那一格**：
   workflow 已经把这几个名字透传给 electron-builder（见 `release.yml` 的 builder step），
   并且按 `MAC_CSC_LINK` 是否为空自动切换 `CSC_IDENTITY_AUTO_DISCOVERY`——没证书时关掉自动发现
   避免空路径炸构建，配上证书后自动启用签名身份。签名 + 公证一起生效，preflight 的签名 warning
   也会消失（CI 的 preflight step 已透传这几个 secret；本地跑要自己导出同名环境变量），
   **不用改 workflow**。

## 每次发布流程

```bash
# 1. 确认 CI 全绿（main 分支）
# 2. 本地先看一眼自检（此时应只剩「未签名」这条 warning）
pnpm run release:preflight
# 3. 升版本
pnpm version patch   # 或 minor / major；会改 package.json 并打 tag
# 4. 推送（tag 触发 release.yml）
git push && git push --tags
```

约束：
- **tag 必须与 package.json 版本一致**——release.yml 有守卫步骤 + preflight 双道，不一致直接失败。
- 首个版本 `v0.1.0`；1.0.0 留给正式发布。
- builder 用 `--publish=never`：产物由 publish job 统一上传，避免 electron-builder 与本 workflow 双份上传。
- publish job 会展平产物并生成 `SHA256SUMS`，与 `latest-mac.yml` / `latest.yml` 一起随 Release 发出
  （未签名阶段唯一的完整性凭据；`shasum -a 256` 与 `sha256sum` 输出格式兼容）。

## 发布后核对

- GitHub Release 页面出现产物：macOS `dmg` / `zip` / `latest-mac.yml`，Windows `Frond-*-setup.exe` / `latest.yml`，以及 `SHA256SUMS`
- 校验和对得上：macOS `shasum -a 256 -c SHA256SUMS`；Windows `Get-FileHash .\Frond-*-setup.exe -Algorithm SHA256`
- 设置 → 更新只做手动检查（DG-6=B）：能检测到新版本并打开下载页即可，不在应用内安装
- e2e 冒烟在本机跑一遍安装包（首启 Onboarding → 胶囊唤起 → 截图一次）
  - 注意首启现在多了「系统权限」那一步（P-3.5），引导页共 5 屏
  - 录屏模块 2026-10-05 已移除，名单里不该再出现「录屏」

## 未签名版本怎么装（当前状态：无签名 / 无公证）

> Decision-015：暂缓签名，1.0 前再定。以下话术直接给用户，不要让他们以为是包坏了。

- **macOS**：从浏览器/微信下载的 dmg 会被 Gatekeeper 拦（「无法验证开发者」）。
  右键点 App →「打开」→ 再点「打开」；或终端 `xattr -d com.apple.quarantine /Applications/Frond.app`。
  本机构建（`pnpm build:unpack`）不携带 quarantine 标记，直接双击即可。
- **Windows**：SmartScreen 报「未知发布者」→「更多信息」→「仍要运行」。
- **自动更新**：DG-6=B 期间已关闭应用内自动安装；Windows 与未签名 macOS 一律 manual 模式，
  只提示新版本并打开下载页，用户手动覆盖安装。这条在正式签名后必须重新验收。
- **Windows beta**：只发 x64 NSIS，未签名；已在本机空目录与 GitHub Actions 干净 `windows-latest` runner 上完成安装/启动/卸载冒烟；真实签名链和交互式 SmartScreen 弹窗仍未验证。

## 已知注意事项

- Linux snap 目标需要 runner 有 snapcraft；如失败可先从 matrix 去掉 snap。
- Windows 为 DG-6=B 未签名 beta（x64），不冒充正式版；Linux 仍只跑 CI 单测矩阵、不发安装包。
- e2e 在 CI 需 xvfb（ci.yml 已配置）；本地直接 `pnpm build && pnpm test:e2e:smoke`。
- 插件市场的完整性是另一条线：索引条目可声明 `sha256`，安装时在解压前校验、声明了就必须命中
  （见 `docs/PLUGIN_DEVELOPMENT.md`「sha256 校验和」）。两边口径一致：**声明了就当真，没声明就明说。**
