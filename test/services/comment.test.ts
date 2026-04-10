import {Effect} from "effect"
import {expect, layer} from "@effect/vitest"

import {Comment, CommentError} from "../../src/services/comment"
import {CommentTestLayer, seedPost, seedSection, seedUser} from "../helpers"

layer(CommentTestLayer)("Comment service", it => {
  it.effect("creates a comment with floor=1 for first comment", () =>
    Effect.gen(function* () {
      const comment = yield* Comment
      const user = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      const post = yield* Effect.promise(() => seedPost(user.id, section.id))
      const result = yield* comment.create(user.id, {postId: post.id, content: "First"})
      expect(result.id).toBeDefined()
      expect(result.floor).toBe(1)
    })
  )

  it.effect("sequential creates get incrementing floors", () =>
    Effect.gen(function* () {
      const comment = yield* Comment
      const user = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      const post = yield* Effect.promise(() => seedPost(user.id, section.id))
      const c1 = yield* comment.create(user.id, {postId: post.id, content: "One"})
      const c2 = yield* comment.create(user.id, {postId: post.id, content: "Two"})
      const c3 = yield* comment.create(user.id, {postId: post.id, content: "Three"})
      expect(c1.floor).toBe(1)
      expect(c2.floor).toBe(2)
      expect(c3.floor).toBe(3)
    })
  )

  it.effect("create fails with not_found when post does not exist", () =>
    Effect.gen(function* () {
      const comment = yield* Comment
      const user = yield* Effect.promise(() => seedUser())
      const err = yield* comment
        .create(user.id, {postId: "00000000-0000-0000-0000-000000000000", content: "X"})
        .pipe(Effect.flip)
      expect(err).toBeInstanceOf(CommentError)
      expect((err as CommentError).reason).toBe("not_found")
    })
  )

  it.effect("create fails with post_locked when post is locked", () =>
    Effect.gen(function* () {
      const comment = yield* Comment
      const user = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      const post = yield* Effect.promise(() => seedPost(user.id, section.id, {status: "locked"}))
      const err = yield* comment.create(user.id, {postId: post.id, content: "X"}).pipe(Effect.flip)
      expect(err).toBeInstanceOf(CommentError)
      expect((err as CommentError).reason).toBe("post_locked")
    })
  )

  it.effect("gets a comment by id", () =>
    Effect.gen(function* () {
      const comment = yield* Comment
      const user = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      const post = yield* Effect.promise(() => seedPost(user.id, section.id))
      const created = yield* comment.create(user.id, {postId: post.id, content: "Hello"})
      const fetched = yield* comment.get(created.id)
      expect(fetched.content).toBe("Hello")
      expect(fetched.floor).toBe(1)
    })
  )

  it.effect("get returns CommentError for nonexistent id", () =>
    Effect.gen(function* () {
      const comment = yield* Comment
      const err = yield* comment.get("00000000-0000-0000-0000-000000000000").pipe(Effect.flip)
      expect(err).toBeInstanceOf(CommentError)
      expect((err as CommentError).reason).toBe("not_found")
    })
  )

  it.effect("lists comments ordered by floor", () =>
    Effect.gen(function* () {
      const comment = yield* Comment
      const user = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      const post = yield* Effect.promise(() => seedPost(user.id, section.id))
      yield* comment.create(user.id, {postId: post.id, content: "A"})
      yield* comment.create(user.id, {postId: post.id, content: "B"})
      const result = yield* comment.list(post.id)
      expect(result.data.length).toBe(2)
      expect(result.data[0].floor).toBe(1)
      expect(result.data[1].floor).toBe(2)
    })
  )

  it.effect("owner can update content", () =>
    Effect.gen(function* () {
      const comment = yield* Comment
      const user = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      const post = yield* Effect.promise(() => seedPost(user.id, section.id))
      const created = yield* comment.create(user.id, {postId: post.id, content: "Old"})
      yield* comment.update(user.id, created.id, "New")
      const fetched = yield* comment.get(created.id)
      expect(fetched.content).toBe("New")
    })
  )

  it.effect("non-owner gets forbidden on update", () =>
    Effect.gen(function* () {
      const comment = yield* Comment
      const owner = yield* Effect.promise(() => seedUser())
      const other = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      const post = yield* Effect.promise(() => seedPost(owner.id, section.id))
      const created = yield* comment.create(owner.id, {postId: post.id, content: "X"})
      const err = yield* comment.update(other.id, created.id, "Y").pipe(Effect.flip)
      expect(err).toBeInstanceOf(CommentError)
      expect((err as CommentError).reason).toBe("forbidden")
    })
  )

  it.effect("remove soft-deletes the comment", () =>
    Effect.gen(function* () {
      const comment = yield* Comment
      const user = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      const post = yield* Effect.promise(() => seedPost(user.id, section.id))
      const created = yield* comment.create(user.id, {postId: post.id, content: "Del"})
      yield* comment.remove(user.id, created.id)
      const fetched = yield* comment.get(created.id)
      expect(fetched.status).toBe("deleted")
    })
  )
})
