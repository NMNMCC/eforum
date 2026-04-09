import {env} from "cloudflare:test"

export async function setup() {
  const migrations = (env as any).TEST_MIGRATIONS
  if (migrations) {
    for (const migration of migrations) {
      await (env as any).Database.exec(migration)
    }
  }
}
