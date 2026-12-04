#!/usr/bin/env node
/**
 * 发布前自检（P-3.6）· CLI
 *
 * 用法：
 *   node scripts/release-preflight.mjs            # 只报告，永远 exit 0（本地随手看）
 *   node scripts/release-preflight.mjs --strict   # 有 blocking 就 exit 1（CI 发布前跑）
 *   ... --target-only                             # 只印生效的发布目标（脚本用）
 *
 * 存在的意义：`pnpm build:mac` 在**发布目标还是占位、产物没签名**的时候同样是绿的，
 * 而这两种状态下发出去的东西要么更新不到、要么被 macOS 判「已损坏」。
 * 判定本体在 scripts/lib/releasePreflight.mjs（纯函数 + 单测），这里只做输入装配。
 */
import { existsSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  evaluateReleaseReadiness,
  readPublishTarget,
  readReferencedBuildAssets,
  checkReleaseAssets
} from './lib/releasePreflight.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const strict = process.argv.includes('--strict')
const targetOnly = process.argv.includes('--target-only')

const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf-8'))
const ymlText = readFileSync(join(ROOT, 'electron-builder.yml'), 'utf-8')
const target = readPublishTarget(ymlText)

if (targetOnly) {
  console.log(target.owner && target.repo ? `${target.owner}/${target.repo}` : '')
  process.exit(0)
}

const result = evaluateReleaseReadiness({
  owner: target.owner,
  repo: target.repo,
  version: pkg.version,
  tag: process.env.GITHUB_REF_NAME && process.env.GITHUB_REF_NAME.startsWith('v')
    ? process.env.GITHUB_REF_NAME
    : '',
  env: process.env,
  platform: process.platform === 'darwin' ? 'mac' : process.platform
})

// 资产缺失也算 blocking：electron-builder.yml 引用了不存在的文件时，
// `pnpm build` 在多数平台上仍是绿的，但 mac 打包会直接失败 / 产物退回默认图标。
const assets = checkReleaseAssets(
  (rel) => existsSync(join(ROOT, rel)),
  readReferencedBuildAssets(ymlText)
)
const blocking = [
  ...result.blocking,
  ...assets.missing.map((rel) => `发布资产缺失：${rel}（被 electron-builder.yml 引用或为分发必需）`)
]
const ok = blocking.length === 0

console.log(
  `发布目标：${result.target ?? '（未配置）'}　版本：${result.version ?? pkg.version}　` +
    `资产：${assets.required.length - assets.missing.length}/${assets.required.length}`
)
for (const line of blocking) console.log(`✗ ${line}`)
for (const line of result.warnings) console.log(`! ${line}`)
if (ok && result.warnings.length === 0) {
  // 非 mac 没有签名档，不能沿用“已签名并公证”的结论（Windows 是明确的未签名 beta）
  const headline =
    process.platform === 'win32'
      ? '✓ 发布链路就绪（目标已配置、资产齐备；Windows 未签名 beta，DG-6=B）'
      : '✓ 发布链路就绪（目标已配置、资产齐备、已签名并公证）'
  console.log(headline)
} else if (ok) console.log('✓ 可以发布（上面 ! 的几项要在发布说明里讲清楚）')

if (strict && !ok) {
  console.error(`\n${blocking.length} 项阻塞，发布不予放行`)
  process.exit(1)
}
