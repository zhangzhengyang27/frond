import { describe, expect, it, vi } from 'vitest'
import {
  collectDigestContext,
  digestAiPrompt,
  digestRange,
  renderDigest,
  type DigestDeps
} from '../digest'
import { sanitizeAction } from '../store'
import type { AIDigestAction } from '../../../../shared/automation'

const at = new Date(2026, 11, 4, 9, 0, 0, 0).getTime()

const deps = (over: Partial<DigestDeps> = {}): DigestDeps => ({
  now: () => at,
  calendar: async () => [
    { title: '晨会', startMs: at + 3_600_000, endMs: at + 5_400_000, allDay: false },
    { title: '昨天的事', startMs: at - 86_400_000, endMs: at - 80_000_000, allDay: false }
  ],
  reminders: () => [
    { title: '交周报', dueAt: at + 7_200_000, completed: false },
    { title: '已做完', completed: true }
  ],
  focus: () => ({ today: 3, week: 11, month: 20 }),
  notes: () => [
    { id: 'n1', title: '会议记录', updatedAt: at - 1000 },
    { id: 'n2', title: '旧笔记', updatedAt: at - 30 * 86_400_000 }
  ],
  ...over
})

const morning: AIDigestAction = {
  type: 'aiDigest',
  template: 'morning',
  sources: ['calendar', 'reminders', 'focus', 'notes'],
  output: 'note'
}

describe('aiDigest 配置清洗', () => {
  it('接受合法动作，sources 去重并剔除未知值', () => {
    expect(
      sanitizeAction({
        type: 'aiDigest',
        template: 'morning',
        sources: ['calendar', 'calendar', 'bogus', 'focus'],
        output: 'note',
        useAI: true
      })
    ).toEqual({
      type: 'aiDigest',
      template: 'morning',
      sources: ['calendar', 'focus'],
      output: 'note',
      useAI: true
    })
  })

  it('模板/输出/sources 缺一不可；useAI 缺省不写（默认本地）', () => {
    expect(
      sanitizeAction({ type: 'aiDigest', template: 'x', sources: ['calendar'], output: 'note' })
    ).toBeNull()
    expect(
      sanitizeAction({ type: 'aiDigest', template: 'morning', sources: [], output: 'note' })
    ).toBeNull()
    expect(
      sanitizeAction({ type: 'aiDigest', template: 'morning', sources: ['calendar'], output: 'x' })
    ).toBeNull()
    expect(
      sanitizeAction({
        type: 'aiDigest',
        template: 'morning',
        sources: ['calendar'],
        output: 'note'
      })
    ).not.toHaveProperty('useAI')
  })
})

describe('collectDigestContext', () => {
  it('按当天过滤日历/提醒/笔记，拿到专注统计', async () => {
    const ctx = await collectDigestContext(morning, deps())
    expect(ctx.calendar.map((e) => e.title)).toEqual(['晨会'])
    expect(ctx.reminders.map((r) => r.title)).toEqual(['交周报'])
    expect(ctx.notes.map((n) => n.id)).toEqual(['n1'])
    expect(ctx.focus).toEqual({ today: 3, week: 11, month: 20 })
    expect(ctx.warnings).toEqual([])
  })

  it('只收集声明的来源：没声明的源完全不调用', async () => {
    const calendar = vi.fn(deps().calendar)
    const reminders = vi.fn(deps().reminders)
    const notes = vi.fn(deps().notes)
    const ctx = await collectDigestContext(
      { ...morning, sources: ['calendar'] },
      deps({ calendar, reminders, notes })
    )
    expect(ctx.calendar).toHaveLength(1)
    expect(ctx.reminders).toEqual([])
    expect(ctx.notes).toEqual([])
    expect(reminders).not.toHaveBeenCalled()
    expect(notes).not.toHaveBeenCalled()
  })

  it('单个来源失败只记 warning，其余照常输出（失败可见，不假装正常）', async () => {
    const ctx = await collectDigestContext(
      morning,
      deps({
        calendar: async () => {
          throw new Error('日历未授权')
        }
      })
    )
    expect(ctx.warnings[0]).toContain('日历未读取')
    expect(ctx.reminders).toHaveLength(1)
    expect(ctx.focus).not.toBeNull()
  })

  it('周报范围是近 7 天，日简报是当天', () => {
    const day = digestRange('morning', at)
    expect(day.to - day.from).toBeLessThan(2 * 86_400_000)
    const week = digestRange('weekly', at)
    expect(week.to - week.from).toBeGreaterThanOrEqual(6 * 86_400_000)
    expect(week.to - week.from).toBeLessThan(8 * 86_400_000)
  })
})

describe('renderDigest', () => {
  it('四块来源都在，标题/时间/空状态正确', async () => {
    const ctx = await collectDigestContext(morning, deps())
    const { title, markdown } = renderDigest(morning, ctx)
    expect(title).toContain('今日简报')
    expect(markdown).toContain('## 日程')
    expect(markdown).toContain('10:00–10:30 晨会')
    expect(markdown).toContain('## 提醒')
    expect(markdown).toContain('交周报')
    expect(markdown).toContain('今日 3 个番茄')
    expect(markdown).toContain('## 最近笔记')
    expect(markdown).toContain('会议记录')
    expect(markdown).not.toContain('昨天的事')
  })

  it('没有数据时直说没有，不编造', async () => {
    const ctx = await collectDigestContext(
      morning,
      deps({ calendar: async () => [], reminders: () => [], notes: () => [] })
    )
    const { markdown } = renderDigest(morning, ctx)
    expect(markdown).toContain('今天没有日程')
    expect(markdown).toContain('没有未完成的提醒')
    expect(markdown).toContain('没有更新笔记')
  })

  it('未声明的来源不会出现在正文里', async () => {
    const ctx = await collectDigestContext({ ...morning, sources: ['calendar'] }, deps())
    const { markdown } = renderDigest({ ...morning, sources: ['calendar'] }, ctx)
    expect(markdown).toContain('## 日程')
    expect(markdown).not.toContain('## 提醒')
    expect(markdown).not.toContain('## 专注')
    expect(markdown).not.toContain('## 最近笔记')
  })

  it('AI 提示词带完整上下文，并要求不补造', async () => {
    const ctx = await collectDigestContext(morning, deps())
    const prompt = digestAiPrompt(morning, ctx)
    expect(prompt).toContain('不要补造')
    expect(prompt).toContain('晨会')
    expect(prompt).toContain('交周报')
  })
})
