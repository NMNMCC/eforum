import {Effect} from "effect"
import {expect, layer} from "@effect/vitest"

import {Post, PostError} from "../../src/services/post"
import {PostTestLayer, seedSection, seedUser} from "../helpers"

layer(PostTestLayer)("Post service", it => {
  it.effect("creates a post and returns its id", () =>
    Effect.gen(function* () {
      const post = yield* Post
      const user = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      const result = yield* post.create(user.id, {
        sectionId: section.id,
        title: "Hello",
        content: "World",
      })
      expect(result.id).toBeDefined()
    })
  )

  it.effect("gets a post with detail", () =>
    Effect.gen(function* () {
      const post = yield* Post
      const user = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      const created = yield* post.create(user.id, {
        sectionId: section.id,
        title: "Detail Test",
        content: "Content here",
      })
      const detail = yield* post.get(created.id)
      expect(detail.title).toBe("Detail Test")
      expect(detail.content).toBe("Content here")
      expect(detail.sectionId).toBe(section.id)
    })
  )

  it.effect("get returns PostError for nonexistent id", () =>
    Effect.gen(function* () {
      const post = yield* Post
      const err = yield* post.get("00000000-0000-0000-0000-000000000000").pipe(Effect.flip)
      expect(err).toBeInstanceOf(PostError)
      expect((err as PostError).reason).toBe("not_found")
    })
  )

  it.effect("lists posts filtered by sectionId", () =>
    Effect.gen(function* () {
      const post = yield* Post
      const user = yield* Effect.promise(() => seedUser())
      const s1 = yield* Effect.promise(() => seedSection())
      const s2 = yield* Effect.promise(() => seedSection())
      yield* post.create(user.id, {sectionId: s1.id, title: "In S1", content: "c"})
      yield* post.create(user.id, {sectionId: s2.id, title: "In S2", content: "c"})
      const result = yield* post.list({sectionId: s1.id})
      expect(result.data.every(p => p.sectionId === s1.id)).toBe(true)
    })
  )

  it.effect("list supports cursor-based pagination", () =>
    Effect.gen(function* () {
      const post = yield* Post
      const user = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      for (let i = 0; i < 3; i++) {
        yield* post.create(user.id, {sectionId: section.id, title: `P${i}`, content: "c"})
      }
      const page1 = yield* post.list({sectionId: section.id, limit: 2})
      expect(page1.data.length).toBe(2)
      expect(page1.cursor).not.toBeNull()
    })
  )

  it.effect("owner can update their post", () =>
    Effect.gen(function* () {
      const post = yield* Post
      const user = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      const created = yield* post.create(user.id, {
        sectionId: section.id,
        title: "Old",
        content: "Old content",
      })
      yield* post.update(user.id, created.id, {title: "New"})
      const detail = yield* post.get(created.id)
      expect(detail.title).toBe("New")
    })
  )

  it.effect("non-owner gets PostError(forbidden) on update", () =>
    Effect.gen(function* () {
      const post = yield* Post
      const owner = yield* Effect.promise(() => seedUser())
      const other = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      const created = yield* post.create(owner.id, {
        sectionId: section.id,
        title: "T",
        content: "C",
      })
      const err = yield* post.update(other.id, created.id, {title: "X"}).pipe(Effect.flip)
      expect(err).toBeInstanceOf(PostError)
      expect((err as PostError).reason).toBe("forbidden")
    })
  )

  it.effect("bypassOwnership allows non-owner update", () =>
    Effect.gen(function* () {
      const post = yield* Post
      const owner = yield* Effect.promise(() => seedUser())
      const other = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      const created = yield* post.create(owner.id, {
        sectionId: section.id,
        title: "T",
        content: "C",
      })
      yield* post.update(other.id, created.id, {title: "Admin Edit"}, {bypassOwnership: true})
      const detail = yield* post.get(created.id)
      expect(detail.title).toBe("Admin Edit")
    })
  )

  it.effect("owner can remove their post", () =>
    Effect.gen(function* () {
      const post = yield* Post
      const user = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      const created = yield* post.create(user.id, {
        sectionId: section.id,
        title: "Del",
        content: "C",
      })
      yield* post.remove(user.id, created.id)
      const err = yield* post.get(created.id).pipe(Effect.flip)
      expect(err).toBeInstanceOf(PostError)
    })
  )

  it.effect("pin and unpin a post", () =>
    Effect.gen(function* () {
      const post = yield* Post
      const user = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      const created = yield* post.create(user.id, {
        sectionId: section.id,
        title: "Pin Me",
        content: "C",
      })
      yield* post.pin(created.id)
      let detail = yield* post.get(created.id)
      expect(detail.isPinned).toBe(true)

      yield* post.unpin(created.id)
      detail = yield* post.get(created.id)
      expect(detail.isPinned).toBe(false)
    })
  )

  it.effect("lock and unlock a post", () =>
    Effect.gen(function* () {
      const post = yield* Post
      const user = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      const created = yield* post.create(user.id, {
        sectionId: section.id,
        title: "Lock Me",
        content: "C",
      })
      yield* post.lock(created.id)
      let detail = yield* post.get(created.id)
      expect(detail.status).toBe("locked")

      yield* post.unlock(created.id)
      detail = yield* post.get(created.id)
      expect(detail.status).toBe("active")
    })
  )

  it.effect("incrementViewCount accumulates", () =>
    Effect.gen(function* () {
      const post = yield* Post
      const user = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      const created = yield* post.create(user.id, {
        sectionId: section.id,
        title: "Views",
        content: "C",
      })
      yield* post.incrementViewCount(created.id)
      yield* post.incrementViewCount(created.id)
      const detail = yield* post.get(created.id)
      expect(detail.viewCount).toBe(2)
    })
  )

  it.effect("saveDraft and listDrafts", () =>
    Effect.gen(function* () {
      const post = yield* Post
      const user = yield* Effect.promise(() => seedUser())
      const draft = yield* post.saveDraft(user.id, {title: "My Draft", content: "WIP"})
      expect(draft.id).toBeDefined()
      const drafts = yield* post.listDrafts(user.id)
      expect(drafts.some(d => d.id === draft.id)).toBe(true)
    })
  )

  it.effect("deleteDraft removes it", () =>
    Effect.gen(function* () {
      const post = yield* Post
      const user = yield* Effect.promise(() => seedUser())
      const draft = yield* post.saveDraft(user.id, {title: "Delete Me"})
      yield* post.deleteDraft(user.id, draft.id)
      const drafts = yield* post.listDrafts(user.id)
      expect(drafts.some(d => d.id === draft.id)).toBe(false)
    })
  )
})
