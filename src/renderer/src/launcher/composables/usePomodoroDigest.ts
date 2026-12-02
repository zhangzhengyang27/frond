/**
 * Frond · 番茄钟日报提示词（C3 第三刀，2026-12-02 自 LauncherApp.vue 抽出）
 *
 * 今天没有专注数据时返回 null（不拿一屏 0 分钟去喂 AI）；有数据则拼成
 * 「整体节奏 + 一条建议」的固定骨架，保证不同模型下产出形状稳定。
 */
export function usePomodoroDigest() {
  /** 番茄钟日报数据聚合（V4 批次5）：今日 trend + 项目分布 → AI 提示词；无数据返回 null */
  async function buildPomodoroDigest(): Promise<string | null> {
    try {
      const [trend, dist] = await Promise.all([
        window.api.pomodoro.stats.getDailyTrend(1),
        window.api.pomodoro.stats.getProjectDistribution(Date.now() - 86400000, Date.now())
      ])
      const today = trend[trend.length - 1]
      if (!today || (today.workMinutes === 0 && today.completedPomodoros === 0)) return null
      const projects = dist
        .filter((d) => d.workMinutes > 0)
        .map((d) => `${d.projectName} ${d.workMinutes} 分钟`)
        .join('、')
      return [
        '请基于我今天的番茄钟专注数据写一份简短日报（中文，3-5 句）：',
        '- 给出整体节奏点评',
        '- 给一条改进建议',
        '',
        `今日数据：完成番茄钟 ${today.completedPomodoros} 个，专注 ${today.workMinutes} 分钟，完成任务 ${today.completedTasks} 个${projects ? `；项目分布：${projects}` : ''}。`
      ].join('\n')
    } catch {
      return null
    }
  }

  return { buildPomodoroDigest }
}
