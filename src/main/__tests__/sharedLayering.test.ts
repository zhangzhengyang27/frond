import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'

/**
 * Frond · 分层门禁：web 编译面（`src/shared` / `src/preload`）不得依赖 `src/main`
 *
 * 为什么需要：`src/shared` 是**主进程与渲染层共享**的一层（`preload` 与 `renderer`
 * 都引它）。它反向依赖 `src/main` 会连带把主进程实现拖进**不该看到它们**的程序里 ——
 * 实测：`src/preload/index.d.ts` 引了 `../main/**` 之后，`typecheck:web` 被迫编译
 * **107 个主进程文件**。
 *
 * 2026-12-03 N6 收口：线格式类型已全部迁到 `src/shared/wire/`，`src/shared` 与
 * `src/preload` 对 main 的 import 均为 0；基线归零，只许保持。新增 IPC 类型必须
 * 定义在 shared，主进程反向 import 再 re-export。
 */

const REPO_ROOT = join(__dirname, '../../..')
const SHARED_DIR = join(REPO_ROOT, 'src/shared')
const PRELOAD_DIR = join(REPO_ROOT, 'src/preload')

/** 棘轮基线（2026-09-24 实测；2026-12-02 契约拆分为 ipc/contract-types.ts）。**只许往下调**，不许往上加。 */
const BASELINE_VIOLATING_FILES: string[] = []
const BASELINE_IMPORT_COUNT = 0

function walkTs(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === 'node_modules') continue
      walkTs(full, out)
    } else if (e.name.endsWith('.ts')) {
      out.push(full)
    }
  }
  return out
}

describe('分层门禁：src/shared 不得依赖 src/main（棘轮）', () => {
  it('违规文件集合与违规条数都不超过基线', () => {
    const files = walkTs(SHARED_DIR)
    // 体量哨兵：扫不到文件说明路径错了，不是「通过」
    expect(files.length, 'src/shared 下一个 .ts 都没扫到 = 路径错').toBeGreaterThan(20)

    const perFile: Array<{ rel: string; hits: string[] }> = []
    for (const f of files) {
      const hits = [...readFileSync(f, 'utf-8').matchAll(/from\s+'((?:\.\.\/)+main\/[^']*)'/g)].map(
        (m) => m[1]!
      )
      if (hits.length)
        perFile.push({
          // 基线用正斜杠写（仓库路径口径）：Windows 的 relative 会给反斜杠，
          // 不归一就会把同一条违规报成「新文件」（B53-4 同款坑）
          rel: relative(SHARED_DIR, f).split('\\').join('/'),
          hits
        })
    }

    const total = perFile.reduce((n, r) => n + r.hits.length, 0)
    const offenders = perFile.map((r) => r.rel).sort()

    expect(
      offenders,
      'src/shared 下出现了**新的**对 src/main 的依赖 —— 共享层不该反向依赖主进程实现：\n  ' +
        offenders.join('\n  ')
    ).toEqual(BASELINE_VIOLATING_FILES)

    expect(
      total,
      `src/shared → src/main 的 import 从基线的 ${BASELINE_IMPORT_COUNT} 条变成了 ${total} 条。\n` +
        '只许下降（还债时把 BASELINE_IMPORT_COUNT 一起调小）；上涨说明又在共享层里引了主进程实现。'
    ).toBeLessThanOrEqual(BASELINE_IMPORT_COUNT)
  })

  it('preload 也不得 import src/main（它是 typecheck:web 的入口，会把主进程拖进来）', () => {
    const hits: string[] = []
    for (const f of walkTs(PRELOAD_DIR)) {
      for (const m of readFileSync(f, 'utf-8').matchAll(/from\s+'((?:\.\.\/)+main\/[^']*)'/g)) {
        hits.push(`${relative(REPO_ROOT, f).split('\\').join('/')} → ${m[1]!}`)
      }
    }
    expect(hits, 'preload 引 main 会让 typecheck:web 重新编译主进程实现').toEqual([])
  })
})
