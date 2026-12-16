import { describe, expect, it } from 'vitest'
import {
  DEFAULT_CONTEXT_CAPTURE_CONFIG,
  DEFAULT_SENSITIVE_APPS,
  asUrlText,
  isBrowserApp,
  isFileManagerApp,
  isImagePath,
  matchSensitiveApp,
  normalizeContextCaptureConfig
} from '../contextCapture'

describe('contextCapture 共享契约', () => {
  it('默认配置开启，且包含密码管理器/银行/终端', () => {
    expect(DEFAULT_CONTEXT_CAPTURE_CONFIG.enabled).toBe(true)
    expect(DEFAULT_SENSITIVE_APPS).toContain('1password')
    expect(DEFAULT_SENSITIVE_APPS).toContain('招商银行')
    expect(DEFAULT_SENSITIVE_APPS).toContain('windowsterminal')
  })

  it('坏配置只修坏字段，不整份回退', () => {
    const config = normalizeContextCaptureConfig({
      enabled: false,
      appBlacklist: ['  Foo ', 'foo', '', 3]
    })
    expect(config.enabled).toBe(false)
    expect(config.appBlacklist).toEqual(['foo'])
  })

  it('黑名单大小写不敏感，返回命中的片段', () => {
    expect(matchSensitiveApp('1Password.exe', ['1password'])).toBe('1password')
    expect(matchSensitiveApp('Code', ['1password'])).toBeNull()
    expect(matchSensitiveApp(null, ['1password'])).toBeNull()
  })

  it('图片扩展名判定', () => {
    expect(isImagePath('C:\\a\\b.PNG')).toBe(true)
    expect(isImagePath('/tmp/a.jpeg')).toBe(true)
    expect(isImagePath('/tmp/a.pdf')).toBe(false)
    expect(isImagePath('noext')).toBe(false)
  })

  it('只把 http(s) 文本当 URL', () => {
    expect(asUrlText(' https://example.com/a?b=1 ')).toBe('https://example.com/a?b=1')
    expect(asUrlText('example.com')).toBeNull()
    expect(asUrlText('javascript:alert(1)')).toBeNull()
    expect(asUrlText('file:///etc/passwd')).toBeNull()
  })

  it('文件管理器与浏览器进程名判定', () => {
    expect(isFileManagerApp('explorer')).toBe(true)
    expect(isFileManagerApp('Finder')).toBe(true)
    expect(isFileManagerApp('Code')).toBe(false)
    expect(isBrowserApp('chrome')).toBe(true)
    expect(isBrowserApp('msedge')).toBe(true)
    expect(isBrowserApp('Safari')).toBe(true)
    expect(isBrowserApp('Finder')).toBe(false)
  })
})
