import {env} from "cloudflare:test"

const db = (env as any).Database as D1Database

// Check if migrations already ran (idempotent across setupFiles invocations)
const {results} = await db
  .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'")
  .all()

if (results.length === 0) {
  const migrations = (env as any).TEST_MIGRATIONS as
    | Array<{name: string; queries: string[]}>
    | undefined
  if (migrations) {
    for (const migration of migrations) {
      for (const query of migration.queries) {
        const sql = query.trim()
        if (sql.length > 0) {
          await db.prepare(sql).run()
        }
      }
    }
  }
}
