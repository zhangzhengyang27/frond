/**
 * Frond · Migration 036 — 本地使用指标（WP8-01）
 *
 * 只存事件名与白名单内的短属性，不存正文、路径、URL、密钥。
 * 默认不自动上传；用户可导出/清空（设置 → 本地使用统计）。
 */
import type Database from 'better-sqlite3'
import type { Migration } from './index'

export const m036_metrics_events: Migration = {
  version: 36,
  name: 'metrics_events',
  up(db: Database.Database) {
    db.transaction(() => {
      db.exec(`CREATE TABLE IF NOT EXISTS metrics_events (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        event      TEXT NOT NULL,
        props_json TEXT NOT NULL DEFAULT '{}',
        created_at INTEGER NOT NULL
      )`)
      db.exec(
        `CREATE INDEX IF NOT EXISTS idx_metrics_events_created ON metrics_events(created_at)`
      )
      db.exec(`CREATE INDEX IF NOT EXISTS idx_metrics_events_event ON metrics_events(event)`)
    })()
  }
}
