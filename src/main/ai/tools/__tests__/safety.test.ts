import { describe, expect, it } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  backupBeforeWrite,
  checkDeletable,
  checkWritablePath
} from '../safety'
import { deleteText, writeText } from '../registry'

async function workspace(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'frond-safety-'))
}

describe('WP4 写入安全闸（DG-3=C）', () => {
  it('白名单内允许，白名单外拒绝（含 .. 逃逸）', async () => {
    const root = await workspace()
    const policy = { roots: [root], allowDelete: false }
    expect((await checkWritablePath(join(root, 'a.txt'), policy)).ok).toBe(true)
    expect((await checkWritablePath(join(root, '..', 'outside.txt'), policy)).ok).toBe(false)
    expect((await checkWritablePath('C:\\Windows\\system.ini', policy)).ok).toBe(false)
    await rm(root, { recursive: true, force: true })
  })

  it('删除需要策略允许 + 显式二次确认', async () => {
    const root = await workspace()
    const target = join(root, 'a.txt')
    await writeFile(target, 'x')
    const deny = await checkDeletable(target, { roots: [root], allowDelete: false }, true)
    expect(deny.ok).toBe(false)
    const need = await checkDeletable(target, { roots: [root], allowDelete: true }, false)
    expect(need.ok).toBe(false)
    expect(need.needConfirm).toBe(true)
    const ok = await checkDeletable(target, { roots: [root], allowDelete: true }, true)
    expect(ok.ok).toBe(true)
    await rm(root, { recursive: true, force: true })
  })

  it('写前备份复制原内容；目标不存在返回 null', async () => {
    const root = await workspace()
    const backupDir = join(root, '.backups')
    const target = join(root, 'a.txt')
    await writeFile(target, 'original')
    const backup = await backupBeforeWrite(target, backupDir)
    expect(backup).toBeTruthy()
    expect(await readFile(backup!, 'utf8')).toBe('original')
    expect(await backupBeforeWrite(join(root, 'missing.txt'), backupDir)).toBeNull()
    await rm(root, { recursive: true, force: true })
  })

  it('files.write 真实落盘：新建、拒绝静默覆盖、覆盖前备份', async () => {
    const root = await workspace()
    const backupDir = join(root, '.backups')
    const target = join(root, 'note.txt')
    await writeText(target, 'v1', false, root, backupDir)
    expect(await readFile(target, 'utf8')).toBe('v1')
    await expect(writeText(target, 'v2', false, root, backupDir)).rejects.toThrow('overwrite')
    const res = await writeText(target, 'v2', true, root, backupDir)
    expect(await readFile(target, 'utf8')).toBe('v2')
    expect(res.backupPath && (await readFile(res.backupPath, 'utf8'))).toBe('v1')
    await expect(writeText(join(root, '..', 'escape.txt'), 'x', false, root, backupDir)).rejects.toThrow(
      '允许写入'
    )
    await rm(root, { recursive: true, force: true })
  })

  it('files.delete：无二次确认不删、确认后先备份再删', async () => {
    const root = await workspace()
    const backupDir = join(root, '.backups')
    const target = join(root, 'gone.txt')
    await writeFile(target, 'keep me')
    await expect(deleteText(target, false, root, backupDir)).rejects.toThrow('二次确认')
    const res = await deleteText(target, true, root, backupDir)
    expect(res.deleted).toBe(true)
    expect(res.backupPath && (await readFile(res.backupPath, 'utf8'))).toBe('keep me')
    await expect(readFile(target, 'utf8')).rejects.toThrow()
    await rm(root, { recursive: true, force: true })
  })
})
