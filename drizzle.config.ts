import {defineConfig} from "drizzle-kit"

export default defineConfig({
  dialect: "sqlite",
  driver: "d1-http",
  casing: "snake_case",
  schema: "./src/services/database/schemas/index.ts",
  out: "./src/services/database/migrations",
  strict: true,
  verbose: true,
})
