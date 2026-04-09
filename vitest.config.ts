import {defineWorkersConfig, readD1Migrations} from "@cloudflare/vitest-pool-workers/config"
import path from "node:path"

export default defineWorkersConfig(async () => {
  const migrationsPath = path.join(__dirname, "src/services/database/migrations")
  const migrations = await readD1Migrations(migrationsPath)

  return {
    test: {
      globals: true,
      setupFiles: ["./test/setup.ts"],
      poolOptions: {
        workers: {
          main: "./src/index.ts",
          singleWorker: true,
          wrangler: {configPath: "./wrangler.jsonc"},
          miniflare: {bindings: {TEST_MIGRATIONS: migrations}},
        },
      },
    },
  }
})
