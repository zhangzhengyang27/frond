/**
 * Frond · AI 写入安全闸（DG-3=C）
 *
 * 四道闸中的三道在这里落地（逐次审批在 ToolRegistry/Agent 的 approve 回调）：
 * 1. 路径白名单：只允许工作区根目录内（realpath 后比较，防 .. 与符号链接逃逸）
 * 2. 删除二次确认：调用方必须显式传 confirmDelete=true，且策略允许删除
 * 3. 写前备份：覆盖/删除已有文件前先复制到备份目录
 *
 * 写工具 files.write / files.delete 已在 registry 暴露，执行器在落盘前调用本模块。
 */
import { copyFile, mkdir, realpath, stat } from 'node:fs/promises'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { randomUUID } from 'node:crypto'

export interface WriteGatePolicy {
  /** 允许写入的根目录（绝对路径） */
  roots: string[]
  allowDelete: boolean
}

export interface GateResult {
  ok: boolean
  path?: string
  reason?: string
}

async function realOrResolved(path: string): Promise<string> {
  const abs = resolve(path)
  try {
    return await realpath(abs)
  } catch {
    // 目标还不存在：逐级向上找最近存在的祖先做 realpath，再把剩余段拼回去
    // （同时解决 Windows 8.3 短路径 ADMINI~1 与长路径比较失败）。
    // 只看直接父目录不够：多级目录都不存在时会回退到词法路径，放过
    // workspace/link(→/etc)/newdir/a.txt 这种「符号链接 + 新建子目录」逃逸。
    const missing: string[] = []
    let cur = abs
    for (let depth = 0; depth < 256; depth++) {
      const parent = dirname(cur)
      if (parent === cur) return abs
      missing.unshift(basename(cur))
      cur = parent
      try {
        return join(await realpath(cur), ...missing)
      } catch {
        // 这一级也不存在，继续向上
      }
    }
    return abs
  }
}

function inside(root: string, target: string): boolean {
  const r = root.endsWith(sep) ? root : `${root}${sep}`
  return target === root || target.startsWith(r)
}

/** 路径白名单检查；目标不存在时按 resolve 后的路径比较，存在时按 realpath 防符号链接逃逸 */
export async function checkWritablePath(
  target: string,
  policy: WriteGatePolicy
): Promise<GateResult> {
  if (!target || typeof target !== 'string') return { ok: false, reason: '路径为空' }
  if (!target.trim()) return { ok: false, reason: '路径为空' }
  const abs = resolve(target)
  const real = await realOrResolved(abs)
  for (const root of policy.roots) {
    const realRoot = await realOrResolved(resolve(root))
    if (inside(realRoot, real)) return { ok: true, path: abs }
  }
  return { ok: false, reason: '路径不在允许写入的工作区内' }
}

export interface DeleteCheck extends GateResult {
  needConfirm: boolean
}

/** 删除闸：白名单 + 策略开关 + 二次确认标记 */
export async function checkDeletable(
  target: string,
  policy: WriteGatePolicy,
  confirmDelete: boolean
): Promise<DeleteCheck> {
  const allowed = await checkWritablePath(target, policy)
  if (!allowed.ok) return { ...allowed, needConfirm: false }
  if (!policy.allowDelete)
    return { ok: false, reason: '当前策略不允许删除文件', needConfirm: false }
  if (!confirmDelete) {
    return { ok: false, reason: '删除需要二次确认（confirmDelete=true）', needConfirm: true }
  }
  return { ...allowed, needConfirm: false }
}

/**
 * 写前备份：目标存在才复制；返回备份路径，目标不存在返回 null。
 * 备份目录由调用方给（生产用 userData/ai-backups，测试用临时目录）。
 */
export async function backupBeforeWrite(target: string, backupDir: string): Promise<string | null> {
  const info = await stat(target).catch(() => null)
  if (!info?.isFile()) return null
  await mkdir(backupDir, { recursive: true })
  const safeName = target.replace(/[\\/:*?"<>|]/g, '_').slice(-120)
  const dest = join(backupDir, `${Date.now()}-${randomUUID().slice(0, 8)}-${safeName}`)
  await copyFile(target, dest)
  return dest
}

/** 备份目录的默认位置（不引 electron，调用方传入 app.getPath('userData')） */
export function defaultBackupDir(userData: string): string {
  return join(userData, 'ai-backups')
}

/** 确保父目录存在（写新文件前调用） */
export async function ensureParentDir(path: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
}
