import {Effect, Layer, ServiceMap} from "effect"
import {and, eq, inArray, sql} from "drizzle-orm"

import type {VoteTarget, VoteType} from "../../enums"
import {Database, DatabaseError, schema} from "../database"
import {VoteError} from "./errors"

export {VoteError} from "./errors"

interface VoteShape {
  readonly cast: (
    userId: string,
    target: VoteTarget,
    targetId: string,
    type: VoteType
  ) => Effect.Effect<void, VoteError | DatabaseError>
  readonly remove: (
    userId: string,
    target: VoteTarget,
    targetId: string
  ) => Effect.Effect<void, VoteError | DatabaseError>
  readonly getUserVotes: (
    userId: string,
    target: VoteTarget,
    targetIds: string[]
  ) => Effect.Effect<Map<string, VoteType>, DatabaseError>
}

export class Vote extends ServiceMap.Service<Vote, VoteShape>()("eforum/Vote") {
  public static readonly layer = Layer.effect(
    Vote,
    Effect.gen(function* () {
      const db = yield* Database

      const adjustScore = (target: VoteTarget, targetId: string, delta: number) => {
        if (target === "post") {
          return db(drizzle =>
            drizzle
              .update(schema.posts)
              .set({vote_score: sql`${schema.posts.vote_score} + ${delta}`})
              .where(eq(schema.posts.id, targetId))
          )
        }
        return db(drizzle =>
          drizzle
            .update(schema.comments)
            .set({vote_score: sql`${schema.comments.vote_score} + ${delta}`})
            .where(eq(schema.comments.id, targetId))
        )
      }

      return Vote.of({
        cast: (userId, target, targetId, type) =>
          Effect.gen(function* () {
            const ownerRows = yield* db(drizzle =>
              drizzle
                .select({
                  userId: target === "post" ? schema.posts.user_id : schema.comments.user_id,
                })
                .from(target === "post" ? schema.posts : schema.comments)
                .where(
                  eq(target === "post" ? schema.posts.id : schema.comments.id, targetId)
                )
                .limit(1)
            )
            if (ownerRows.length === 0) {
              return yield* new VoteError({reason: "not_found", message: "Target not found"})
            }
            if (ownerRows[0].userId === userId) {
              return yield* new VoteError({
                reason: "self_vote",
                message: "Cannot vote on own content",
              })
            }

            const existing = yield* db(drizzle =>
              drizzle
                .select({id: schema.votes.id, type: schema.votes.type})
                .from(schema.votes)
                .where(
                  and(
                    eq(schema.votes.user_id, userId),
                    eq(schema.votes.target, target),
                    eq(schema.votes.target_id, targetId)
                  )
                )
                .limit(1)
            )

            if (existing.length > 0) {
              const old = existing[0]
              if (old.type === type) {
                return yield* new VoteError({
                  reason: "already_voted",
                  message: "Already voted with the same type",
                })
              }
              yield* db(drizzle =>
                drizzle.update(schema.votes).set({type}).where(eq(schema.votes.id, old.id))
              )
              const delta = type === "up" ? 2 : -2
              yield* adjustScore(target, targetId, delta)
            } else {
              yield* db(drizzle =>
                drizzle
                  .insert(schema.votes)
                  .values({user_id: userId, target, target_id: targetId, type})
              )
              const delta = type === "up" ? 1 : -1
              yield* adjustScore(target, targetId, delta)
            }
          }),

        remove: (userId, target, targetId) =>
          Effect.gen(function* () {
            const existing = yield* db(drizzle =>
              drizzle
                .select({id: schema.votes.id, type: schema.votes.type})
                .from(schema.votes)
                .where(
                  and(
                    eq(schema.votes.user_id, userId),
                    eq(schema.votes.target, target),
                    eq(schema.votes.target_id, targetId)
                  )
                )
                .limit(1)
            )
            if (existing.length === 0) {
              return yield* new VoteError({reason: "not_found", message: "Vote not found"})
            }
            const old = existing[0]
            yield* db(drizzle => drizzle.delete(schema.votes).where(eq(schema.votes.id, old.id)))
            const delta = old.type === "up" ? -1 : 1
            yield* adjustScore(target, targetId, delta)
          }),

        getUserVotes: (userId, target, targetIds) =>
          Effect.gen(function* () {
            if (targetIds.length === 0) {
              return new Map<string, VoteType>()
            }
            const rows = yield* db(drizzle =>
              drizzle
                .select({targetId: schema.votes.target_id, type: schema.votes.type})
                .from(schema.votes)
                .where(
                  and(
                    eq(schema.votes.user_id, userId),
                    eq(schema.votes.target, target),
                    inArray(schema.votes.target_id, targetIds)
                  )
                )
            )
            return new Map(rows.map(r => [r.targetId, r.type as VoteType]))
          }),
      })
    })
  )
}
