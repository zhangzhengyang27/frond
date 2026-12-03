import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ClipboardHistoryService } from '../ClipboardHistoryService'

/**
 * 剪贴板 OCR 的状态语义（与 ScreenshotIndexService 2026-09-25 的修正对齐）：
 *
 * 「识别跑通、图里没有字」是**成功**，记 done + 空文本；
 * 只有识别抛错才是 failed。此前记 failed 会让历史里堆假失败，
 * 一旦后续做「failed 可重试」就会对着一堆成功的空图反复重跑。
 */

const recognize = vi.fn<(path: string) => Promise<{ data: { text: string } }>>()

vi.mock('tesseract.js', () => ({
  createWorker: async () => ({
    recognize: (p: string) => recognize(p),
    terminate: async () => undefined
  })
}))

let svc: InstanceType<typeof ClipboardHistoryService>
let dir: string

beforeEach(() => {
  recognize.mockReset()
  dir = mkdtempSync(join(tmpdir(), 'frond-clip-ocr-'))
  svc = new ClipboardHistoryService()
  ;(svc as unknown as { dir: string }).dir = dir
  ;(svc as unknown as { items: unknown[] }).items = [
    { id: 'i1', kind: 'image', filePath: '/img/empty.png', createdAt: 1 }
  ]
})

afterEach(() => {
  // 清掉 300ms 的落盘定时器：目录马上要删，留着就是一条写入到已删目录的尾巴
  const timer = (svc as unknown as { persistTimer: ReturnType<typeof setTimeout> | null })
    .persistTimer
  if (timer) clearTimeout(timer)
  rmSync(dir, { recursive: true, force: true })
})

const runJob = (id: string, path: string): Promise<void> =>
  (
    svc as unknown as { runOcrJob: (id: string, path: string) => Promise<void> }
  ).runOcrJob(id, path)

describe('ClipboardHistoryService OCR 状态', () => {
  it('识别成功但没有文字 → done + ocrText 空（不是 failed）', async () => {
    recognize.mockResolvedValue({ data: { text: '   \n ' } })
    await runJob('i1', '/img/empty.png')

    const item = (
      svc as unknown as { items: Array<{ ocrStatus?: string; ocrText?: string }> }
    ).items[0]
    expect(item?.ocrStatus).toBe('done')
    expect(item?.ocrText).toBeUndefined()
  })

  it('识别出文字 → done + ocrText 落内容', async () => {
    recognize.mockResolvedValue({ data: { text: '  发票 2026  \n' } })
    await runJob('i1', '/img/text.png')

    const item = (
      svc as unknown as { items: Array<{ ocrStatus?: string; ocrText?: string }> }
    ).items[0]
    expect(item?.ocrStatus).toBe('done')
    expect(item?.ocrText).toBe('发票 2026')
  })

  it('识别抛错 → failed（只有这一种情况算失败）', async () => {
    recognize.mockRejectedValue(new Error('worker crashed'))
    await runJob('i1', '/img/broken.png')

    const item = (svc as unknown as { items: Array<{ ocrStatus?: string }> }).items[0]
    expect(item?.ocrStatus).toBe('failed')
  })
})
