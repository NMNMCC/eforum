import {Effect, Layer, ServiceMap} from "effect"
import {and, eq, inArray} from "drizzle-orm"

import type {VoteTarget, VoteType} from "../../enums"
import {Database, DatabaseError, schema} from "../database"
import {VoteError} from "./errors"
import {adjustScore, targetTable} from "./helpers"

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

      return Vote.of({
        cast: (userId, target, targetId, type) =>
          Effect.gen(function* () {
            // Dynamic table dispatch — stays as select().from()
            const t = targetTable[target]
            const rows = yield* db(drizzle =>
              drizzle.select({userId: t.userId}).from(t.table).where(eq(t.id, targetId)).limit(1)
            )
            if (rows.length === 0) {
              return yield* new VoteError({reason: "not_found", message: "Target not found"})
            }
            if (rows[0].userId === userId) {
              return yield* new VoteError({
                reason: "self_vote",
                message: "Cannot vote on own content",
              })
            }

            const existing = yield* db(d =>
              d.query.votes.findFirst({
                where: {user_id: userId, target, target_id: targetId},
                columns: {id: true, type: true},
              })
            )

            if (existing) {
              if (existing.type === type) {
                return yield* new VoteError({
                  reason: "already_voted",
                  message: "Already voted with the same type",
                })
              }
              yield* db(drizzle =>
                drizzle.update(schema.votes).set({type}).where(eq(schema.votes.id, existing.id))
              )
              yield* adjustScore(db, target, targetId, type === "up" ? 2 : -2)
            } else {
              yield* db(drizzle =>
                drizzle
                  .insert(schema.votes)
                  .values({user_id: userId, target, target_id: targetId, type})
              )
              yield* adjustScore(db, target, targetId, type === "up" ? 1 : -1)
            }
          }),

        remove: (userId, target, targetId) =>
          Effect.gen(function* () {
            const existing = yield* db(d =>
              d.query.votes.findFirst({
                where: {user_id: userId, target, target_id: targetId},
                columns: {id: true, type: true},
              })
            )
            if (!existing) {
              return yield* new VoteError({reason: "not_found", message: "Vote not found"})
            }
            yield* db(drizzle =>
              drizzle.delete(schema.votes).where(eq(schema.votes.id, existing.id))
            )
            yield* adjustScore(db, target, targetId, existing.type === "up" ? -1 : 1)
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
