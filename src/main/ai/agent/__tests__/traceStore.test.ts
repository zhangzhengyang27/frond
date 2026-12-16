import { describe, expect, it } from 'vitest'
import { redactAgentArgs } from '../traceStore'

describe('WP4-03 任务记录脱敏', () => {
  it('key/token/password/authorization 一律替换，普通参数保留', () => {
    const out = redactAgentArgs({
      query: '会议',
      apiKey: 'sk-secret',
      nested: { access_token: 'abc', password: 'pw', path: 'C:\\a.txt' },
      list: [{ Authorization: 'Bearer x' }]
    }) as Record<string, unknown>
    expect(out.query).toBe('会议')
    expect(out.apiKey).toBe('[已脱敏]')
    const nested = out.nested as Record<string, unknown>
    expect(nested.access_token).toBe('[已脱敏]')
    expect(nested.password).toBe('[已脱敏]')
    expect(nested.path).toBe('C:\\a.txt')
    expect((out.list as Array<Record<string, unknown>>)[0]?.Authorization).toBe('[已脱敏]')
  })

  it('超长字符串与超长数组被截断，避免记录膨胀', () => {
    const out = redactAgentArgs({
      text: 'x'.repeat(500),
      arr: Array.from({ length: 30 }, (_, i) => i)
    }) as Record<string, unknown>
    expect((out.text as string).length).toBeLessThanOrEqual(301)
    expect(out.arr as number[]).toHaveLength(20)
  })
})
