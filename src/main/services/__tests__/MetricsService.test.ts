import { describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
import { m036_metrics_events } from '../../db/migrations/036_metrics_events'
import { MetricsService, sanitizeMetric } from '../MetricsService'

function memDb(): Database.Database {
  const db = new Database(':memory:')
  m036_metrics_events.up(db)
  return db
}

describe('sanitizeMetric：白名单与最小化', () => {
  it('只留该事件声明的属性，正文/路径/URL 键直接丢弃', () => {
    const clean = sanitizeMetric('action_completed', {
      action: 'summarize',
      group: 'ai',
      ok: true,
      text: '这是一段正文',
      path: 'C:\\secret\\a.txt',
      url: 'https://secret.example'
    })
    expect(clean).toEqual({
      event: 'action_completed',
      props: { action: 'summarize', group: 'ai', ok: true }
    })
  })

  it('未知事件拒绝；字符串截断 100；非有限数字丢弃', () => {
    expect(sanitizeMetric('not_an_event', {})).toBeNull()
    const clean = sanitizeMetric('provider_switched', { provider: 'x'.repeat(200) })
    expect((clean!.props.provider as string).length).toBe(100)
    expect(
      sanitizeMetric('agent_task_completed', { state: 'done', steps: Infinity })!.props
    ).toEqual({
      state: 'done'
    })
  })

  it('workspace 只记布尔，绝不记路径', () => {
    const clean = sanitizeMetric('agent_task_started', { workspace: 'C:\\Users\\me\\project' })
    expect(clean!.props).toEqual({ workspace: true })
    expect(sanitizeMetric('agent_task_started', { workspace: false })!.props).toEqual({
      workspace: false
    })
  })
})

describe('MetricsService：本地写入 / 导出 / 清空', () => {
  it('写入后可列出、统计、导出，clear 返回删除条数', () => {
    const db = memDb()
    try {
      const svc = new MetricsService(() => db)
      svc.record('app_launch', { version: '0.3.0', platform: 'win32' })
      svc.record('app_launch', { version: '0.3.0', platform: 'win32' })
      svc.record('provider_switched', { provider: 'ollama' })
      expect(svc.list()).toHaveLength(3)
      expect(svc.stats()).toEqual([
        { event: 'app_launch', count: 2 },
        { event: 'provider_switched', count: 1 }
      ])
      const exported = JSON.parse(svc.exportJson()) as { schema: number; events: unknown[] }
      expect(exported.schema).toBe(1)
      expect(exported.events).toHaveLength(3)
      expect(svc.clear()).toBe(3)
      expect(svc.list()).toEqual([])
    } finally {
      db.close()
    }
  })

  it('导出内容不含被丢弃的自由文本', () => {
    const db = memDb()
    try {
      const svc = new MetricsService(() => db)
      svc.record('action_completed', {
        action: 'summarize',
        group: 'ai',
        ok: true,
        text: '秘密正文'
      } as never)
      const text = svc.exportJson()
      expect(text).not.toContain('秘密正文')
      expect(text).toContain('summarize')
    } finally {
      db.close()
    }
  })
})
