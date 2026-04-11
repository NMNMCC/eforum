import {Array, Effect, Layer, Option, Schema, ServiceMap} from "effect"
import {and, eq, inArray, sql} from "drizzle-orm"

import type {VoteTarget, VoteType} from "../../enums"
import {Database, DatabaseError, type DrizzleDatabaseEffect, schema} from "../database"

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
            const t = targetTable[target]
            const rows = yield* db(drizzle =>
              drizzle.select({userId: t.userId}).from(t.table).where(eq(t.id, targetId)).limit(1)
            )
            const owner = yield* Array.head(rows).pipe(
              Option.match({
                onNone: () =>
                  Effect.fail(new VoteError({reason: "not_found", message: "Target not found"})),
                onSome: Effect.succeed,
              })
            )
            if (owner.userId === userId) {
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

const targetTable = {
  post: {
    table: schema.posts,
    score: schema.posts.vote_score,
    id: schema.posts.id,
    userId: schema.posts.user_id,
  },
  comment: {
    table: schema.comments,
    score: schema.comments.vote_score,
    id: schema.comments.id,
    userId: schema.comments.user_id,
  },
} as const

const adjustScore = (
  db: DrizzleDatabaseEffect,
  target: VoteTarget,
  targetId: string,
  delta: number
) => {
  const t = targetTable[target]
  return db(drizzle =>
    drizzle
      .update(t.table)
      .set({vote_score: sql`${t.score} + ${delta}`})
      .where(eq(t.id, targetId))
  ).pipe(Effect.asVoid)
}

export class VoteError extends Schema.TaggedErrorClass<VoteError>()("VoteError", {
  reason: Schema.Literals(["already_voted", "not_found", "self_vote"]),
  message: Schema.String,
}) {}
