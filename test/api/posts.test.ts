import {SELF} from "cloudflare:test"
import {describe, expect, it} from "vitest"

import {authFetch, seedPost, seedSection, seedUser, signUp} from "../helpers"

describe("Post API", () => {
  describe("GET /api/posts", () => {
    it("returns 200 with paginated data", async () => {
      const res = await SELF.fetch("http://localhost:8787/api/posts")
      expect(res.status).toBe(200)
      const body = (await res.json()) as any
      expect(body.data).toBeDefined()
      expect(Array.isArray(body.data)).toBe(true)
    })
  })

  describe("GET /api/posts/:id", () => {
    it("returns 200 for existing post", async () => {
      const user = await seedUser()
      const section = await seedSection()
      const post = await seedPost(user.id, section.id, {title: "API Post", content: "Body"})
      const res = await SELF.fetch(`http://localhost:8787/api/posts/${post.id}`)
      expect(res.status).toBe(200)
      const body = (await res.json()) as any
      expect(body.title).toBe("API Post")
    })

    it("returns 404 for nonexistent post", async () => {
      const res = await SELF.fetch(
        "http://localhost:8787/api/posts/00000000-0000-0000-0000-000000000000"
      )
      expect(res.status).toBe(404)
    })
  })

  describe("POST /api/posts", () => {
    it("returns 401 without auth", async () => {
      const res = await SELF.fetch("http://localhost:8787/api/posts", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({sectionId: "x", title: "T", content: "C"}),
      })
      expect(res.status).toBe(401)
    })

    it("authenticated user can create a post", async () => {
      const signup = await signUp("poster", `poster-${Date.now()}@test.local`, "password123456")
      const section = await seedSection()
      const res = await authFetch(signup.cookie ?? signup.token!, "/api/posts", {
        method: "POST",
        body: JSON.stringify({sectionId: section.id, title: "New Post", content: "Content here"}),
      })
      expect(res.status).toBe(200)
      const body = (await res.json()) as any
      expect(body.id).toBeDefined()
    })
  })

  describe("PATCH /api/posts/:id", () => {
    it("owner can update their post", async () => {
      const signup = await signUp(
        "owner-patch",
        `owner-patch-${Date.now()}@test.local`,
        "password123456"
      )
      const section = await seedSection()
      const post = await seedPost(signup.userId!, section.id, {title: "Original", content: "C"})
      const res = await authFetch(signup.cookie ?? signup.token!, `/api/posts/${post.id}`, {
        method: "PATCH",
        body: JSON.stringify({title: "Updated"}),
      })
      expect(res.status).toBe(200)
    })
  })

  describe("DELETE /api/posts/:id", () => {
    it("owner can delete their post", async () => {
      const signup = await signUp(
        "owner-del",
        `owner-del-${Date.now()}@test.local`,
        "password123456"
      )
      const section = await seedSection()
      const post = await seedPost(signup.userId!, section.id, {title: "Del Me", content: "C"})
      const res = await authFetch(signup.cookie ?? signup.token!, `/api/posts/${post.id}`, {
        method: "DELETE",
      })
      expect(res.status).toBe(200)
    })
  })
})
