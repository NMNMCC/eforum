import {lstatSync, readdirSync, symlinkSync, unlinkSync} from "node:fs"
import {join, resolve} from "node:path"

const migrationsDir = resolve("./src/services/database/migrations")

// Remove existing symlinks
for (const entry of readdirSync(migrationsDir)) {
  const full = join(migrationsDir, entry)
  if (entry.endsWith(".sql") && lstatSync(full).isSymbolicLink()) {
    unlinkSync(full)
  }
}

// Collect migration directories sorted by timestamp
const dirs = readdirSync(migrationsDir, {withFileTypes: true})
  .filter(d => d.isDirectory())
  .map(d => d.name)
  .sort()

// Create numbered symlinks: 0001_name.sql -> timestamp_name/migration.sql
for (let i = 0; i < dirs.length; i++) {
  const dir = dirs[i]
  const name = dir.replace(/^\d+_/, "")
  const num = String(i + 1).padStart(4, "0")
  symlinkSync(`${dir}/migration.sql`, join(migrationsDir, `${num}_${name}.sql`))
}
