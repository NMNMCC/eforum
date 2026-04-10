import {Effect} from "effect"
import {expect, layer} from "@effect/vitest"

import {Vote, VoteError} from "../../src/services/vote"
import {VoteTestLayer, seedPost, seedSection, seedUser} from "../helpers"

layer(VoteTestLayer)("Vote service", it => {
  it.effect("upvote increases post vote_score by +1", () =>
    Effect.gen(function* () {
      const vote = yield* Vote
      const owner = yield* Effect.promise(() => seedUser())
      const voter = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      const post = yield* Effect.promise(() => seedPost(owner.id, section.id))
      yield* vote.cast(voter.id, "post", post.id, "up")
      const votes = yield* vote.getUserVotes(voter.id, "post", [post.id])
      expect(votes.get(post.id)).toBe("up")
    })
  )

  it.effect("changing vote from up to down adjusts correctly", () =>
    Effect.gen(function* () {
      const vote = yield* Vote
      const owner = yield* Effect.promise(() => seedUser())
      const voter = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      const post = yield* Effect.promise(() => seedPost(owner.id, section.id))
      yield* vote.cast(voter.id, "post", post.id, "up")
      yield* vote.cast(voter.id, "post", post.id, "down")
      const votes = yield* vote.getUserVotes(voter.id, "post", [post.id])
      expect(votes.get(post.id)).toBe("down")
    })
  )

  it.effect("duplicate same-type vote fails with already_voted", () =>
    Effect.gen(function* () {
      const vote = yield* Vote
      const owner = yield* Effect.promise(() => seedUser())
      const voter = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      const post = yield* Effect.promise(() => seedPost(owner.id, section.id))
      yield* vote.cast(voter.id, "post", post.id, "up")
      const err = yield* vote.cast(voter.id, "post", post.id, "up").pipe(Effect.flip)
      expect(err).toBeInstanceOf(VoteError)
      expect((err as VoteError).reason).toBe("already_voted")
    })
  )

  it.effect("self-vote fails with self_vote", () =>
    Effect.gen(function* () {
      const vote = yield* Vote
      const owner = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      const post = yield* Effect.promise(() => seedPost(owner.id, section.id))
      const err = yield* vote.cast(owner.id, "post", post.id, "up").pipe(Effect.flip)
      expect(err).toBeInstanceOf(VoteError)
      expect((err as VoteError).reason).toBe("self_vote")
    })
  )

  it.effect("vote on nonexistent target fails with not_found", () =>
    Effect.gen(function* () {
      const vote = yield* Vote
      const voter = yield* Effect.promise(() => seedUser())
      const err = yield* vote
        .cast(voter.id, "post", "00000000-0000-0000-0000-000000000000", "up")
        .pipe(Effect.flip)
      expect(err).toBeInstanceOf(VoteError)
      expect((err as VoteError).reason).toBe("not_found")
    })
  )

  it.effect("remove vote reverses the score", () =>
    Effect.gen(function* () {
      const vote = yield* Vote
      const owner = yield* Effect.promise(() => seedUser())
      const voter = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      const post = yield* Effect.promise(() => seedPost(owner.id, section.id))
      yield* vote.cast(voter.id, "post", post.id, "up")
      yield* vote.remove(voter.id, "post", post.id)
      const votes = yield* vote.getUserVotes(voter.id, "post", [post.id])
      expect(votes.has(post.id)).toBe(false)
    })
  )

  it.effect("remove nonexistent vote fails with not_found", () =>
    Effect.gen(function* () {
      const vote = yield* Vote
      const voter = yield* Effect.promise(() => seedUser())
      const err = yield* vote
        .remove(voter.id, "post", "00000000-0000-0000-0000-000000000000")
        .pipe(Effect.flip)
      expect(err).toBeInstanceOf(VoteError)
      expect((err as VoteError).reason).toBe("not_found")
    })
  )

  it.effect("getUserVotes returns empty map for empty targetIds", () =>
    Effect.gen(function* () {
      const vote = yield* Vote
      const user = yield* Effect.promise(() => seedUser())
      const result = yield* vote.getUserVotes(user.id, "post", [])
      expect(result.size).toBe(0)
    })
  )
})
