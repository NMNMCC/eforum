import {SELF} from "cloudflare:test"
import {describe, expect, it} from "vitest"

import {ACL_ALLOW} from "../../src/services/acl/permissions"
import {authFetch, seedAclEntry, seedSection, signUp} from "../helpers"

describe("Section API", () => {
  describe("GET /api/sections", () => {
    it("returns 200 with an array", async () => {
      const res = await SELF.fetch("http://localhost:8787/api/sections")
      expect(res.status).toBe(200)
      const body = await res.json()
      expect(Array.isArray(body)).toBe(true)
    })
  })

  describe("GET /api/sections/tree", () => {
    it("returns 200", async () => {
      const res = await SELF.fetch("http://localhost:8787/api/sections/tree")
      expect(res.status).toBe(200)
    })
  })

  describe("GET /api/sections/:id", () => {
    it("returns 200 for existing section", async () => {
      const section = await seedSection({name: "API Test Section"})
      const res = await SELF.fetch(`http://localhost:8787/api/sections/${section.id}`)
      expect(res.status).toBe(200)
      const body = (await res.json()) as any
      expect(body.name).toBe("API Test Section")
    })

    it("returns 404 for nonexistent section", async () => {
      const res = await SELF.fetch(
        "http://localhost:8787/api/sections/00000000-0000-0000-0000-000000000000"
      )
      expect(res.status).toBe(404)
    })
  })

  describe("POST /api/sections", () => {
    it("returns 401 without auth token", async () => {
      const res = await SELF.fetch("http://localhost:8787/api/sections", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({name: "Unauthorized"}),
      })
      expect(res.status).toBe(401)
    })

    it("returns 403 for non-admin user", async () => {
      const signup = await signUp(
        "nonadmin",
        `nonadmin-sec-${Date.now()}@test.local`,
        "password123456"
      )
      expect(signup.token).toBeTruthy()
      const res = await authFetch(signup.cookie ?? signup.token!, "/api/sections", {
        method: "POST",
        body: JSON.stringify({name: "Forbidden"}),
      })
      expect(res.status).toBe(403)
    })

    it("admin can create a section", async () => {
      const signup = await signUp(
        "admin-sec",
        `admin-sec-${Date.now()}@test.local`,
        "password123456"
      )
      expect(signup.userId).toBeTruthy()
      await seedAclEntry({
        subjectType: "user",
        subjectId: signup.userId!,
        permission: "a_board",
        setting: ACL_ALLOW,
      })
      const res = await authFetch(signup.cookie ?? signup.token!, "/api/sections", {
        method: "POST",
        body: JSON.stringify({name: `Admin Created ${Date.now()}`}),
      })
      expect(res.status).toBe(200)
      const body = (await res.json()) as any
      expect(body.id).toBeDefined()
    })
  })

  describe("PATCH /api/sections/:id", () => {
    it("admin can update a section", async () => {
      const signup = await signUp(
        "admin-upd",
        `admin-upd-${Date.now()}@test.local`,
        "password123456"
      )
      await seedAclEntry({
        subjectType: "user",
        subjectId: signup.userId!,
        permission: "a_board",
        setting: ACL_ALLOW,
      })
      const section = await seedSection({name: "Before Update"})
      const res = await authFetch(signup.cookie ?? signup.token!, `/api/sections/${section.id}`, {
        method: "PATCH",
        body: JSON.stringify({name: "After Update"}),
      })
      expect(res.status).toBe(200)
    })

    it("non-admin gets 403", async () => {
      const signup = await signUp("user-upd", `user-upd-${Date.now()}@test.local`, "password123456")
      const section = await seedSection()
      const res = await authFetch(signup.cookie ?? signup.token!, `/api/sections/${section.id}`, {
        method: "PATCH",
        body: JSON.stringify({name: "Nope"}),
      })
      expect(res.status).toBe(403)
    })
  })

  describe("DELETE /api/sections/:id", () => {
    it("admin can delete a section", async () => {
      const signup = await signUp(
        "admin-del",
        `admin-del-${Date.now()}@test.local`,
        "password123456"
      )
      await seedAclEntry({
        subjectType: "user",
        subjectId: signup.userId!,
        permission: "a_board",
        setting: ACL_ALLOW,
      })
      const section = await seedSection({name: "Delete Me"})
      const res = await authFetch(signup.cookie ?? signup.token!, `/api/sections/${section.id}`, {
        method: "DELETE",
      })
      expect(res.status).toBe(200)
    })

    it("non-admin gets 403", async () => {
      const signup = await signUp("user-del", `user-del-${Date.now()}@test.local`, "password123456")
      const section = await seedSection()
      const res = await authFetch(signup.cookie ?? signup.token!, `/api/sections/${section.id}`, {
        method: "DELETE",
      })
      expect(res.status).toBe(403)
    })
  })
})
