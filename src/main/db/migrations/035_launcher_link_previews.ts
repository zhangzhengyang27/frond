/**
 * Frond · Migration 035 — 链接预览缓存（B3）
 *
 * 选中一条链接类结果时才去抓它的 OG 数据（用户决策：不在输入时就预抓），
 * 抓回来的东西必须落库，否则每次选中都重打对方站点一次——既不礼貌也慢。
 *
 * 表设计上刻意分成两类状态：
 * - `status='ok'`   → 有内容，`fetched_at` 到了 TTL 就重抓；
 * - `status='empty'` → 页面能打开但没有任何可用元数据，**也要缓存**：不然这类页面会被
 *   反复抓，等于对「没有 OG 的站点」罚得更重；
 * - `status='error'` → 抓取失败（超时/403/DNS），带一个短 TTL，过几分钟允许再试。
 *
 * `image_path` 存的是本机绝对路径（图存在 userData/link-previews/），
 * 不存二进制：这张表要参与备份/导出的可能性很高，塞 blob 会让它变得不可读。
 *
 * 幂等：CREATE TABLE IF NOT EXISTS + 索引 IF NOT EXISTS。
 */
import type Database from 'better-sqlite3'
import type { Migration } from './index'

export const m035_launcher_link_previews: Migration = {
  version: 35,
  name: 'launcher_link_previews',
  up(db: Database.Database) {
    db.transaction(() => {
      db.exec(`CREATE TABLE IF NOT EXISTS launcher_link_previews (
        url         TEXT PRIMARY KEY,
        title       TEXT,
        description TEXT,
        site_name   TEXT,
        image_path  TEXT,
        status      TEXT NOT NULL DEFAULT 'ok',
        fetched_at  INTEGER NOT NULL
      )`)
      db.exec(
        `CREATE INDEX IF NOT EXISTS idx_launcher_link_previews_fetched ON launcher_link_previews(fetched_at)`
      )
    })()
  }
}
