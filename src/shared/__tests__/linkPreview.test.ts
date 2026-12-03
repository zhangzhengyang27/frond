import { describe, it, expect } from 'vitest'
import { parseLinkPreview, isPreviewStale, isPreviewableUrl } from '../linkPreview'

/**
 * 链接预览解析（B3）。样本照真实页面的写法裁：og 与 twitter 混着写、
 * 图片用相对路径、描述里带标签和实体，这些才是会翻车的地方。
 */
describe('parseLinkPreview', () => {
  it('OG 优先：title / description / site_name / image 全取到', () => {
    const html = `
      <html><head>
        <title>页面自带标题</title>
        <meta property="og:title" content="OG 标题">
        <meta property="og:description" content="OG 描述">
        <meta property="og:site_name" content="示例站">
        <meta property="og:image" content="https://cdn.example.com/a.png">
        <meta name="description" content="原生描述">
      </head></html>`
    expect(parseLinkPreview(html, 'https://example.com/post')).toEqual({
      title: 'OG 标题',
      description: 'OG 描述',
      siteName: '示例站',
      imageUrl: 'https://cdn.example.com/a.png'
    })
  })

  it('没有 OG 时回退 <title> 与 meta description', () => {
    const html = `<head><title>  Hello &amp; World  </title>
      <meta name="description" content="一段描述"></head>`
    const meta = parseLinkPreview(html, 'https://example.com/')
    expect(meta.title).toBe('Hello & World')
    expect(meta.description).toBe('一段描述')
    expect(meta.imageUrl).toBeNull()
  })

  it('相对图片地址按页面地址解析成绝对地址', () => {
    const html = `<meta property="og:image" content="/img/cover.png">`
    expect(parseLinkPreview(html, 'https://a.com/blog/post').imageUrl).toBe(
      'https://a.com/img/cover.png'
    )
  })

  it('非 http(s) 的图片地址直接丢（data: / file: 不预览）', () => {
    expect(
      parseLinkPreview(
        `<meta property="og:image" content="data:image/png;base64,AAA">`,
        'https://a.com'
      ).imageUrl
    ).toBeNull()
    expect(
      parseLinkPreview(`<meta property="og:image" content="file:///etc/passwd">`, 'https://a.com')
        .imageUrl
    ).toBeNull()
  })

  it('单双引号、大小写、属性顺序都认', () => {
    const html = `<META content='后写的内容' PROPERTY='og:title'>`
    expect(parseLinkPreview(html, 'https://a.com').title).toBe('后写的内容')
  })

  it('描述里的标签与实体被清掉，连续空白压成一个空格', () => {
    const html = `<meta property="og:description" content="&lt;b&gt;粗体&lt;/b&gt;   两个空格&#39;引号&#x27;">`
    expect(parseLinkPreview(html, 'https://a.com').description).toBe("粗体 两个空格'引号'")
  })

  it('超长标题截断并加省略号（不把整段塞进卡片）', () => {
    const long = 'x'.repeat(300)
    const title = parseLinkPreview(
      `<meta property="og:title" content="${long}">`,
      'https://a.com'
    ).title
    expect(title).toHaveLength(200)
    expect(title?.endsWith('…')).toBe(true)
  })

  it('空 / 畸形 HTML 不抛，字段全 null', () => {
    expect(parseLinkPreview('', 'https://a.com')).toEqual({
      title: null,
      description: null,
      siteName: null,
      imageUrl: null
    })
    expect(parseLinkPreview('<meta property=', 'https://a.com').title).toBeNull()
    // base 本身非法时，相对图片解析失败也不该抛
    expect(
      parseLinkPreview('<meta property="og:image" content="/x.png">', 'not-a-url').imageUrl
    ).toBeNull()
  })

  it('twitter:card 兜底：没有 og 时取 twitter:title / image', () => {
    const html = `<meta name="twitter:title" content="推文标题">
      <meta name="twitter:image" content="https://a.com/t.jpg">`
    const meta = parseLinkPreview(html, 'https://a.com')
    expect(meta.title).toBe('推文标题')
    expect(meta.imageUrl).toBe('https://a.com/t.jpg')
  })
})

describe('isPreviewStale · TTL 口径（B3）', () => {
  const now = 1_800_000_000_000
  it('ok/empty 七天内算新，过了就过期', () => {
    expect(isPreviewStale(now - 6 * 24 * 3600_000, 'ok', now)).toBe(false)
    expect(isPreviewStale(now - 8 * 24 * 3600_000, 'empty', now)).toBe(true)
  })

  it('error 只钉十分钟：临时网络问题不该钉死一整天', () => {
    expect(isPreviewStale(now - 5 * 60_000, 'error', now)).toBe(false)
    expect(isPreviewStale(now - 11 * 60_000, 'error', now)).toBe(true)
  })

  it('时钟回拨 / 时间戳非法都当作过期', () => {
    expect(isPreviewStale(now + 3600_000, 'ok', now)).toBe(true)
    expect(isPreviewStale(0, 'ok', now)).toBe(true)
    expect(isPreviewStale(Number.NaN, 'empty', now)).toBe(true)
  })
})

describe('isPreviewableUrl', () => {
  it('只认 http(s)，其余协议与超长串一律不抓', () => {
    expect(isPreviewableUrl('https://a.com/x')).toBe(true)
    expect(isPreviewableUrl('http://a.com')).toBe(true)
    expect(isPreviewableUrl('file:///C:/secret.txt')).toBe(false)
    expect(isPreviewableUrl('javascript:alert(1)')).toBe(false)
    expect(isPreviewableUrl('  ')).toBe(false)
    expect(isPreviewableUrl(`https://a.com/${'x'.repeat(3000)}`)).toBe(false)
    expect(isPreviewableUrl(42)).toBe(false)
  })
})
