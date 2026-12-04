import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  put: vi.fn(),
  readText: vi.fn(),
  frontmostAppName: vi.fn(),
  frontmostBrowserUrl: vi.fn(),
  captureSelectedText: vi.fn(),
  captureSelectedFiles: vi.fn()
}))

vi.mock('electron', () => ({ clipboard: { readText: mocks.readText } }))
vi.mock('../../launcher/docStore', () => ({
  getLauncherDocStore: () => ({ get: mocks.get, put: mocks.put })
}))
vi.mock('../../modules/focusShield', () => ({
  frontmostAppName: mocks.frontmostAppName,
  frontmostBrowserUrl: mocks.frontmostBrowserUrl
}))
vi.mock('../selectionCapture', () => ({
  captureSelectedText: mocks.captureSelectedText,
  captureSelectedFiles: mocks.captureSelectedFiles
}))
vi.mock('../../services/LogService', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

import { captureSystemContext } from '../contextCapture'

describe('captureSystemContext', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.get.mockReturnValue({ data: { enabled: true, appBlacklist: ['1password'] } })
    mocks.frontmostAppName.mockResolvedValue('Code')
    mocks.frontmostBrowserUrl.mockResolvedValue(null)
    mocks.readText.mockReturnValue('')
    mocks.captureSelectedText.mockResolvedValue({ ok: false, error: 'no-selection' })
    mocks.captureSelectedFiles.mockResolvedValue({ ok: false, files: [], error: 'no-selection' })
  })

  it('敏感应用直接跳过，连捕获函数都不调用', async () => {
    mocks.frontmostAppName.mockResolvedValue('1Password')
    const result = await captureSystemContext()
    expect(result).toMatchObject({ ok: false, error: 'sensitive-app', app: '1Password' })
    expect(mocks.captureSelectedText).not.toHaveBeenCalled()
    expect(mocks.captureSelectedFiles).not.toHaveBeenCalled()
  })

  it('Explorer 选中单张图片 → image 上下文', async () => {
    mocks.frontmostAppName.mockResolvedValue('explorer')
    mocks.captureSelectedFiles.mockResolvedValue({
      ok: true,
      files: [{ path: 'C:\\shots\\a.png', name: 'a.png', isFolder: false, isImage: true }]
    })
    const result = await captureSystemContext()
    expect(result.context).toEqual({ kind: 'image', path: 'C:\\shots\\a.png' })
    expect(result.source).toBe('image')
  })

  it('Explorer 选中文件 → file 上下文（不读正文）', async () => {
    mocks.frontmostAppName.mockResolvedValue('explorer')
    mocks.captureSelectedFiles.mockResolvedValue({
      ok: true,
      files: [
        { path: 'C:\\a.md', name: 'a.md', isFolder: false, isImage: false },
        { path: 'C:\\b.txt', name: 'b.txt', isFolder: false, isImage: false }
      ]
    })
    const result = await captureSystemContext()
    expect(result.context).toEqual({
      kind: 'file',
      paths: ['C:\\a.md', 'C:\\b.txt'],
      names: ['a.md', 'b.txt']
    })
  })

  it('macOS 浏览器前台优先返回标签 URL', async () => {
    mocks.frontmostAppName.mockResolvedValue('Google Chrome')
    mocks.frontmostBrowserUrl.mockResolvedValue({
      app: 'Google Chrome',
      url: 'https://example.com/x'
    })
    const result = await captureSystemContext()
    expect(result).toMatchObject({
      ok: true,
      source: 'url',
      context: { kind: 'url', url: 'https://example.com/x', title: 'Google Chrome' }
    })
    expect(mocks.captureSelectedText).not.toHaveBeenCalled()
  })

  it('没有选中文本时，浏览器回退剪贴板 URL', async () => {
    mocks.frontmostAppName.mockResolvedValue('msedge')
    mocks.readText.mockReturnValue('https://example.com/fallback')
    const result = await captureSystemContext()
    expect(result).toMatchObject({
      ok: true,
      source: 'clipboard',
      context: { kind: 'url', url: 'https://example.com/fallback' }
    })
  })

  it('文本捕获失败且无回退 → no-context，并带上应用名', async () => {
    const result = await captureSystemContext()
    expect(result).toMatchObject({ ok: false, error: 'no-context', app: 'Code' })
  })

  it('关闭总开关后仍可捕获文本，但不再尝试文件/浏览器', async () => {
    mocks.get.mockReturnValue({ data: { enabled: false, appBlacklist: [] } })
    mocks.frontmostAppName.mockResolvedValue('explorer')
    mocks.captureSelectedText.mockResolvedValue({ ok: true, text: '一段文本' })
    const result = await captureSystemContext()
    expect(result).toMatchObject({ ok: true, source: 'text' })
    expect(mocks.captureSelectedFiles).not.toHaveBeenCalled()
  })

  it('forceText 跳过文件/URL 识别（保留旧划词入口）', async () => {
    mocks.frontmostAppName.mockResolvedValue('explorer')
    mocks.captureSelectedFiles.mockResolvedValue({
      ok: true,
      files: [{ path: 'C:\\a.txt', name: 'a.txt', isFolder: false, isImage: false }]
    })
    mocks.captureSelectedText.mockResolvedValue({ ok: true, text: '选中文字' })
    const result = await captureSystemContext({ forceText: true })
    expect(result).toMatchObject({ ok: true, source: 'text' })
    expect(mocks.captureSelectedFiles).not.toHaveBeenCalled()
  })
})
