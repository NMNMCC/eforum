import {SELF} from "cloudflare:test"
import {describe, expect, it} from "vitest"

describe("GET /api/health", () => {
  it("returns 200", async () => {
    const res = await SELF.fetch("http://localhost:8787/health")
    expect(res.status).toBe(200)
  })
})
