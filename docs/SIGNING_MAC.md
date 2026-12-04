# Frond · macOS 签名与公证（SIGNING_MAC）

> **重生说明**：本文件原件与 `docs/ROUTING.md` 同在 2026-09-22 桌面删除事故中丢失，各备份池无副本
> （`HANDOFF.md:695-697`），2026-09-23 从代码重生成。目录表对本文的期望是「macOS 签名公证细节」
> （`docs/README.md:26`），`docs/RELEASE.md:61` 把证书细节指给本文。
>
> **本文的事实来源**（逐行读过）：`electron-builder.yml` · `.github/workflows/release.yml` ·
> `docs/RELEASE.md` · `scripts/lib/releasePreflight.mjs` · `scripts/release-preflight.mjs` ·
> `package.json` · `pnpm-lock.yaml` · `.gitignore` · `src/renderer/*.html`（CSP）·
> 以及 `build/entitlements.mac.plist` / `build/entitlements.mac.inherit.plist`（2026-12-03 已存在）。
>
> **状态口径（重要）**：本项目**当前没有 Apple 开发者证书**。本文写成「证书一到，按这几步补完」的
> 操作文档，**不是**已完成流程的记录。判据沿用 `RELEASE.md:6-7`（「只差证书」那一格）与
> `RELEASE.md:61-63`（五项到位即补齐），**不另立口径**。
>
> **标记约定**（每条结论后必带）：
> 【码】仓库代码/配置可证实（给 `文件:行号`）｜【本机】2026-09-23 本机实测（只跑只读命令，
> **未执行任何 `codesign` / `notarytool` / 构建**）｜【未跑】需要证书或联网，本机一次都没跑过，
> **不得当作已验证**。
>
> **2026-12-03 复核**：`build/` 资产已齐（`entitlements.mac.plist`、`entitlements.mac.inherit.plist`、
> `icon.icns`、`icon.png`）；`package.json` 已有 `release:preflight`，CI 也加了 `--strict` step；
> SHA256SUMS / `latest-mac.yml` 已纳入发布上传；publish 目标已从占位换成真仓库。**仍然没有
> Apple 证书**，签名/公证两格与 §6/§7 依旧【未跑】。

---

## 1. 现在到底在哪一格

| 环节 | 现状 | 证据 | 标记 |
| --- | --- | --- | --- |
| 构建产物链路 | 通：`electron-vite build` → `electron-builder --mac --publish=never` | `release.yml:71-72`、`release.yml:91`（`--publish=never` 的理由在 `:92-93`） | 【码】 |
| 产物目录 | 统一到 `out/make` | `electron-builder.yml:5-7`（注释明写「与 release.yml 的 artifact 路径保持一致」）；CI glob `release.yml:32-37` | 【码】 |
| `out/make` 实体 | Windows 本机**不存在** | 2026-12-03 查 `Test-Path out/make` 为 false；未在 Windows 打 mac 包 | 【本机】 |
| 代码签名 | **未做**（无 `CSC_LINK`） | `releasePreflight.mjs:63,65-68` 判「未签名」为 warning；`electron-builder.yml:100-103` 只写了证书怎么给，没给 | 【码】+【未跑】 |
| 公证 | **未做**（缺三个 APPLE_* ） | `releasePreflight.mjs:64,69-70`；`electron-builder.yml:92-99` 把 `notarize: true` 打开了，但注释 `:94-96` 点明需要注入 env | 【码】+【未跑】 |
| entitlements 文件 | **已具备**：`build/entitlements.mac.plist`（主 app）与 `build/entitlements.mac.inherit.plist`（helper）；`build/icon.icns` / `icon.png` 也在 | `electron-builder.yml:81,83`；2026-12-03 `Get-ChildItem build` | 【码】 |
| 分发 | GitHub Release，上传 `.dmg` / `.zip` / `latest-mac.yml` / `SHA256SUMS` | `release.yml:176-205` | 【码】 |
| 自动更新目标 | **已配置真仓库** `zhangzhengyang27/frond`（不再是占位） | `electron-builder.yml` 的 `publish` 段 | 【码】 |

**本机实跑一次自检（2026-12-03，只读）**：`pnpm run release:preflight` →
「发布目标：zhangzhengyang27/frond　版本：0.3.0　资产：5/5」，唯一 blocking 是本机没有
`GH_TOKEN`（产物传不上 Release）；Windows 上不触发 macOS 签名 warning。 【本机】

> 这条读数是本文的基准状态：**签名/公证确实只缺凭据**；2026-09-23 记的 5 处口径问题已在
> 2026-12-03 复核中全部关闭（§8）。

---

## 2. 五项 secrets（照 `RELEASE.md:47-53` 原样，不另立口径）

| # | GitHub Secret 名 | 说明（`RELEASE.md` 原文口径） | 在 CI 里映射到哪个 env | 证据 |
| --- | --- | --- | --- | --- |
| 1 | `APPLE_ID` | Apple ID 邮箱 | `APPLE_ID` | `release.yml:112` |
| 2 | `APPLE_APP_SPECIFIC_PASSWORD` | appleid.apple.com → App-Specific Passwords | `APPLE_APP_SPECIFIC_PASSWORD` | `release.yml:113` |
| 3 | `APPLE_TEAM_ID` | 10 位 Team ID | `APPLE_TEAM_ID` | `release.yml:114` |
| 4 | `MAC_CSC_LINK` | Developer ID Application 证书 .p12（base64） | **`CSC_LINK`** | `release.yml:118` |
| 5 | `MAC_CSC_KEY_PASSWORD` | .p12 导出密码 | **`CSC_KEY_PASSWORD`** | `release.yml:119` |

三条易错点：

1. **secret 名 ≠ env 名**：mac 的证书两项在仓库里叫 `MAC_CSC_LINK` / `MAC_CSC_KEY_PASSWORD`，
   经 `release.yml:118-119` 改名喂给 electron-builder 认的 `CSC_LINK` / `CSC_KEY_PASSWORD`。
   配 secret 时写反 = 静默未签名（`releasePreflight.mjs:63` 只看 `CSC_LINK`）。 【码】
2. 判定用的是 `CSC_LINK` + `APPLE_ID` + `APPLE_TEAM_ID` + `APPLE_APP_SPECIFIC_PASSWORD`
   四个 env 名字（`releasePreflight.mjs:32,63-64,80`），**不看** GitHub secret 名。 【码】
3. 本地跑签名**不走这五项**：不给 `CSC_LINK` 时 electron-builder 自己去系统 keychain 找
   `"Developer ID Application: Your Name (TEAMID)"`（`electron-builder.yml:72-75`，本地调试公证可用
   `notarytool --store-in-keychain-profile` 持久化，注释 `:68`）。 【码】

---

## 3. 证书本体：要哪一种、怎么导出

| 项 | 结论 | 证据 / 标记 |
| --- | --- | --- |
| 类型 | **Developer ID Application**（不是 App Store 的 `3rd Party Mac Developer Application`，也不是 `Developer ID Installer`） | `RELEASE.md:52`（「Developer ID Application 证书 .p12」）与 `:58`、`release.yml:88` 的 `security export` 命令里的证书名都是这一支；`electron-builder.yml:75` 同 【码】 |
| 与 `hardenedRuntime` 的关系 | 配置里 `hardenedRuntime: true` 已开（`electron-builder.yml:70`），而公证要求签名 + hardened runtime | 该行本身【码】；「公证要求 hardened runtime」属 Apple 通用约束，**本仓库内没有文档写过** → 未证实 |
| 账号年费 / 需要什么会员 | 未证实 | 仓内无记录（`RELEASE.md:46-53` 只列凭据，不谈账号） |
| 导出 .p12 + base64 | `security export -t cert -k "keychain login" -f pkcs12 -P "$PASS" -o cert.p12 "Developer ID Application: Your Name (TEAMID)"` 然后 `base64 -i cert.p12 \| pbcopy` | 命令抄自 `RELEASE.md:55-60`；**本机没有该证书，一次没跑过** 【未跑】 |

---

## 4. 证书到位后的一次性补齐清单（按顺序做，别跳）

| 步 | 动作 | 现在为什么卡 / 依据 | 标记 |
| --- | --- | --- | --- |
| 0 | 先跑 `node scripts/release-preflight.mjs` 记基准读数 | 文档写的 `pnpm run release:preflight` 目前**跑不起来**（§8-1） | 【本机】 |
| 1 | 核对 `build/entitlements.mac.plist` 与 `build/entitlements.mac.inherit.plist` 是否覆盖当前能力（文件已存在，见 §5.3） | `electron-builder.yml:81,83` 均已指向真实文件；`build/` 还有 `icon.icns` / `icon.png` | 【码】 |
| 2 | 配 §2 的五项 secrets；workflow 的 env 块已透传完，无需再改 | `RELEASE.md:62-63` 与 `release.yml:74-82,103-119` | 【码】 |
| 3 | 本地签名构建：`CSC_LINK=… CSC_KEY_PASSWORD=… pnpm build:mac` | 脚本链 `package.json:33` = `pnpm run build && electron-builder --mac`；`build` 内含 `typecheck`（`:23`） | 【未跑】 |
| 4 | 公证：走 §6 手工链（**先手工跑通**，再依赖 CI 自动） | `electron-builder.yml:97` `notarize: true` 让 CI 在构建内自动提交 | 【未跑】 |
| 5 | 验签与钉票校验：§7 | `gatekeeperAssess: false`（`:99`）→ 构建不会自己评估 | 【未跑】 |
| 6 | 打 tag 走 CI 出签名产物 | `RELEASE.md:65-79`（tag 与 `package.json` 版本必须一致，守卫在 `release.yml:60-67`） | 【未跑】 |
| 7 | 与签名无关但同属「能发」：核对 `package.json` 的 homepage 与 `dev-app-update.yml` / `AutoUpdateService.ts` 头注释是否仍指旧占位仓库 | 已统一为 `zhangzhengyang27/frond`（2026-12-04 修复 `package.json` homepage；`dev-app-update` / `AutoUpdateService` 早已是真实仓库） | 【已完成】 |

---

## 5. 配置逐项解释

### 5.1 `electron-builder.yml` 里与签名直接相关的五处

| 键 | 值 | 行 | 为什么这么设（有码的写码，没码的标未证实） | 本机状态 |
| --- | --- | --- | --- | --- |
| `mac.hardenedRuntime` | `true` | `:98` | 公证的前置开关（Apple 通用约束，仓内无文档 → 未证实为何开） | 【码】值 / 【未跑】效果 |
| `mac.notarize` | `true` | `:97` | 让 electron-builder 构建后自动提交公证。注释 `:94` 说走 `electron-notarize`，**实际依赖是 `@electron/notarize@2.5.0`**（`pnpm-lock.yaml`），注释口径旧了 | 【码】 |
| `mac.entitlements` | `build/entitlements.mac.plist` | `:81` | 主 app 的 hardened runtime 授权；文件已存在（3.1KB，含 JIT / 库校验 / 网络 / 设备 / 用户文件） | **已存在** 【码】 |
| `mac.entitlementsInherit` | `build/entitlements.mac.inherit.plist` | `:83` | 「inherit」给 Helper 应用（每个 BrowserWindow 的渲染/helper 进程）；文件已存在（1.2KB，含 `com.apple.security.inherit`） | **已存在** 【码】 |
| `mac.gatekeeperAssess` | `false` | `:99` | 值为码可证；「为什么关」仓内无注释（推测是构建机上 `spctl` 评估不可信）→ **未证实** | 【码】 |
| `mac.identity` / `forceCodeSigning` | **未配** | 全文无该键 | 依注释 `:100-103` 走 keychain 自动查找。**后果未证实**：没有 `Developer ID Application` 身份时是静默出未签名产物还是报错，本机没有证书无法判 | 【未跑】 |

### 5.2 `mac.extendInfo` 四条用途串 + 一个开关（`:84-89`）

这些串不是签名凭据，但它们进的是 `.app` 的 `Info.plist`，**改一次就要重签一次**，故与本文同条链路。
2026-12-03 复核：录屏模块已下线，摄像头/麦克风/Downloads 三条现在**没有对应的在役代码**；
它们仍留在配置里，删除与否属于产品取舍，本文只记录「当前无消费者」。

| 键 | 行 | 谁在用它（代码证据） | 不开会怎样 |
| --- | --- | --- | --- |
| `NSCameraUsageDescription` | `:85` | 原录屏摄像头叠加层（`useStreamManager.ts`）已随录屏模块删除；当前无消费者 | 当前不触发该权限；保留属历史配置 |
| `NSMicrophoneUsageDescription` | `:86` | 原录屏麦克风轨已随录屏模块删除；当前无消费者 | 同上 |
| `NSDocumentsFolderUsageDescription` | `:87` | **未证实**：全仓无 `getPath('documents')` 直接读者；合理解释是给「用户经打开/保存对话框选到文稿」的 TCC 文案 | — |
| `NSDownloadsFolderUsageDescription` | `:88` | **未证实**：原录像落 Downloads（`screenRecorder.ts`）已删除，当前无 `getPath('downloads')` 读者 | — |
| `NSCameraUseContinuityCameraDeviceType: true` | `:89` | **未证实**：仓内无注释、无对应消费代码 | — |

### 5.3 `build/entitlements.mac.plist` 实际内容（文件已存在，2026-12-03 读）

主 app（3.1KB）实际给了 8 个键：

| entitlement | 文件里的理由 | 现状 |
| --- | --- | --- |
| `com.apple.security.cs.allow-jit` / `allow-unsigned-executable-memory` / `allow-dyld-environment-variables` | Electron/V8 启动与 helper 注入 | 【码】已写 |
| `com.apple.security.cs.disable-library-validation` | 加载 `better-sqlite3` / `uiohook-napi` / `node-screenshots` / `@parcel/watcher` 与 asar 外二进制 | 【码】已写；注释里还提 `@ffmpeg-installer`，录屏删除后这条已无消费者 |
| `com.apple.security.network.client` / `network.server` | 插件市场、WebDAV、AI、MCP（server 给 127.0.0.1 本地 server） | 【码】已写 |
| `com.apple.security.device.audio-input` / `camera` | 注释写「录屏模块真实使用」，但录屏已删除，当前无消费者 | 【码】仍保留；可删，但改 plist 要重签 |
| `com.apple.security.files.user-selected.read-write` | 录屏保存 / 导出 / 导入 db / 归档目录均走 dialog | 【码】已写；录屏那半已无消费者 |

Helper（`entitlements.mac.inherit.plist`，1.2KB）给了 `com.apple.security.inherit` +
JIT / unsigned-executable-memory / disable-library-validation / audio-input / network.client。

**刻意没开** `com.apple.security.app-sandbox`：本项目走「hardened runtime + 非沙箱」，与 Mac App Store
分发互斥；是否刻意为之仓内无记录（未证实）。所有条目都**未在真机 `codesign -d --entitlements` 验过**。

---

## 6. 公证命令链（`notarytool` 现代写法）——**本节整段【未跑】**

证书到手后**先本地手工跑通这四步**，再让 CI 自动做。以下路径里的 `Frond-<ver>` 形态来自
`electron-builder.yml:2`（`productName: Frond`）与 `:77`（dmg `artifactName: ${name}-${version}.${ext}`），
`.app` 落点按 `output: out/make`（`:7`）推为 `out/make/mac/Frond.app`——**具体子目录未跑过，属推断**。

```bash
# 0) 前置：产物已由 §4 步骤 3 签好（未签名的包公证会被直接拒）
ls out/make/*.dmg out/make/mac/Frond.app

# 1) 一次性存凭据（只给本地调试用；CI 走环境变量，不建 profile）
xcrun notarytool store-credentials frond-notarize \
  --apple-id "$APPLE_ID" \
  --team-id "$APPLE_TEAM_ID" \
  --password "$APPLE_APP_SPECIFIC_PASSWORD"

# 2) 提交并等终态（--wait 轮询到 Accepted / Invalid，省掉手写循环）
xcrun notarytool submit "out/make/Frond-0.1.0.dmg" \
  --keychain-profile frond-notarize --wait

# 3) 被拒时取逐文件日志（zip 与 .app 也可提交，通常三份都要分别过）
xcrun notarytool log <request-id> --keychain-profile frond-notarize

# 4) 钉票据：staple 对 .dmg 与 .app 都做一次，离线首启才不依赖网络取票
xcrun stapler staple "out/make/Frond-0.1.0.dmg"
xcrun stapler staple "out/make/mac/Frond.app"
```

CI 形态**不需要**上面这四步：`notarize: true`（`electron-builder.yml:69`）+ `release.yml:83-85`
三个 env 齐了即在构建 job 内由 `@electron/notarize` 完成（`RELEASE.md:62-63` 同口径）。 【码】

**没跑过所以别当已验证的点**：
① `@electron/notarize@2.5.0` 到底给 `notarytool` 传了哪些参数（是否 `--wait`、是否 macOptions 分叉）；
② `asarUnpack` 出来的 ffmpeg / `.node` / 以及 `extraResources` 里 `plugins/` 的文件（`electron-builder.yml:33-46`）
会不会被判 `The binary is not signed` / unsupported files；
③ `.app` 与 `.dmg` 是否都要单独 submit；④ App Store 时间戳 vs 公证时间戳的差异是否影响 CI 缓存复用。
以上四项：未证实。

---

## 7. 验签与 Gatekeeper 判定（**整段【未跑】**）

```bash
codesign --verify --deep --strict --verbose=2 out/make/mac/Frond.app
codesign -dvv --entitlements - out/make/mac/Frond.app | sed -n '1,60p'   # 看 §5.3 那些项是否真进了 plist
spctl -a -t open --context context:primary-signature -vv out/make/Frond-0.1.0.dmg
xcrun stapler validate out/make/Frond-0.1.0.dmg
```

| 说明 | 依据 |
| --- | --- |
| 这四项是「证书到位后判断有没有**真**签上/钉上」的判据；本仓库当前**没有**任何自动执行它们的代码 | 全 `.github/` 无 `codesign` / `notarytool` / `stapler` 命中【本机】；`release.yml` 的 step 列表在 `:39-104` |
| 构建期不做 Gatekeeper 评估是配置显式选的 | `electron-builder.yml:71` `gatekeeperAssess: false` 【码】 |
| 未签名在用户侧的真实表现：首次打开报「已损坏 / 无法验证开发者」，要右键 → 打开；更严的 Gatekeeper 版本连右键都不给 | `RELEASE.md:29-30`（现象记录）【码】；本机无签名产物可比对 → 现象本身【未跑】 |
| 「已签名但未公证」这一档的判据 | `releasePreflight.mjs:69-70`（只在 `CSC_LINK` 有、APPLE_* 缺时冒这条 warning）【码】 |

---

## 8. 「只差证书」这句话的边界（2026-12-03 复核后已清零）

2026-09-23 版记了 5 处口径对不上；本轮逐条对照，**5 条都已落地**：

| # | 原问题 | 现状 | 依据 |
| --- | --- | --- | --- |
| 1 | `package.json` 没有 `release:preflight` 脚本 | 已有：`release:preflight` = `node scripts/release-preflight.mjs` | `package.json:35` |
| 2 | CI 没接 preflight `--strict` | 已有独立 step，且在 install/build 之前跑；签名变量一并透传 | `release.yml:69-82` |
| 3 | 没有 `SHA256SUMS` | publish job 会展平产物并 `sha256sum` 生成，随 Release 上传 | `release.yml:178-205` |
| 4 | 上传物不含 `latest-mac.yml` | 已加入 `dist/latest-mac.yml` | `release.yml:35,201-205` |
| 5 | 签名决策在 `DECISIONS.md` 里找不到 | 已有 Decision-015「签名/公证暂缓」 | `DECISIONS.md:248-260` |

**结论**：签名/公证现在确实只差 Apple 证书与五项 secrets；`RELEASE.md` 的「五项到位即生效」与
workflow 自动切换 `CSC_IDENTITY_AUTO_DISCOVERY` 的实现一致。证书到手后按 §4 走即可。

**附注（已修复）**：`buildResources: build` 指向的目录现在存在 `entitlements.mac.plist`、
`entitlements.mac.inherit.plist`、`icon.icns`、`icon.png`，preflight 也会把缺失资产判成 blocking。

---

## 9. 与签名同一条链路的打包红线（只列影响签名面的项）

| 项 | 配置 | 行 | 和签名/公证的关系 | 标记 |
| --- | --- | --- | --- | --- |
| `asarUnpack` | `resources/**`、`out/main/file-index-worker.js` + `chunks/**`、`uiohook-napi`、`better-sqlite3`、`bindings`、`file-uri-to-path`、`node-screenshots*`、`@parcel/watcher-darwin-*` | `:23-45` | unpacked 出来的可执行文件与 `.node` **必须在签名覆盖范围内**，否则 hardened runtime 下加载即失败。为什么这些要 unpack：注释 `:27-28`（`.node` 不能从 asar 内加载）、`:39-43`（utilityProcess.fork 不支持 asar 路径） | 【码】配置 / 【未跑】签名后果 |
| `extraResources` | `plugins.json → resources/plugins.json`；`plugins/ → resources/plugins/`（6 种扩展名白名单 filter） | `:33-46` | 落在 `Contents/Resources` 下的文件同样参与整体 bundle 签名；**市场包另有一套 sha256 校验**（`RELEASE.md:98-99`），两条线别混 | 【码】 |
| `files` 排除 | `docs/e2e/scripts/.github` 等目录、根 `plugins/**` 与 `plugins.json`、`*.traineddata`、`draft_*` | `:15-24` | 排除项缩小签名面；`draft_*`「绝不能随安装包分发」（注释 `:20`）。traineddata 由运行时下载（`.gitignore:17-18`） | 【码】 |
| `output` | `out/make` | `:7` | 与 CI glob `out/make/**/*.dmg` / `.zip`（`release.yml:32-37`）绑死；改了忘同步，`if-no-files-found: error`（`:104`）会让 job 直接红 | 【码】 |
| artifact 名 | dmg `${name}-${version}.${ext}`、nsis 同名形态 | `:49-50`、`:76-77` | §6/§7 命令里的文件名以此为准 | 【码】 |
| `npmRebuild: false` | `:87` | 不让 electron-builder 重编译原生模块，靠 `pnpm rebuild:native` 先编（`release.yml:63-66` → `package.json:28`） | 被签名的 `.node` 因此是 **pnpm 的产物**，非 builder 产物：换机器/换缓存时签名对象可能变 | 【码】+【未跑】 |
| `electronDownload.mirror` | `https://npmmirror.com/mirrors/electron/` | `:98-99` | CI 的 electron 二进制走第三方镜像（全文 99 行，无 checksum / verify 类键）。与签名无关但同属分发可信度，顺手记 | 【码】+【未跑】 |
| matrix 只有 mac | `release.yml:29-37`（win/linux 项被注释掉，原因见 `:25-28` 与 `RELEASE.md:95-96`） | — | 现阶段公证只有一条链路要管 | 【码】 |

---

## 10. 未证实清单（合并，便于证书到手后逐条消）

1. ~~`build/entitlements.mac.plist` 缺失时 electron-builder 的行为~~：文件已存在，问题消失。
2. §5.1 `mac.identity` 未配且 keychain 无匹配身份时的行为（静默未签名 or 失败）——未证实。
3. §5.1 `gatekeeperAssess: false` 与 §5.2 `NSCameraUseContinuityCameraDeviceType`、
   `NSDocumentsFolderUsageDescription` 的**设立动机**——仓内无依据，未证实。
4. §5.3 的 entitlement 列表虽已落地，但**一条都没在真机验过**（未跑构建、未跑 `codesign -d --entitlements`）。
5. §6 四项（notarytool 参数、unpacked 二进制是否被拒、`.app`/`.dmg` 是否分别 submit、时间戳差异影响）——未证实。
6. §7 四条校验命令的实际输出——未跑。
7. Apple 开发者账号的类型/年费要求——仓内无记录，未证实。
8. ~~§8 表头 5 条是「从未接上」还是事故丢失~~：2026-12-03 复核确认 5 条均已落地，问题关闭。
