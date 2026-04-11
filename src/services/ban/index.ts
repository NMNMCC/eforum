import {Effect, Layer, Schema, ServiceMap} from "effect"
import {eq} from "drizzle-orm"

import {Database, DatabaseError, schema} from "../database"

interface BanShape {
  readonly ban: (
    userId: string,
    bannedBy: string,
    reason?: string
  ) => Effect.Effect<void, BanError | DatabaseError>
  readonly unban: (userId: string) => Effect.Effect<void, BanError | DatabaseError>
  readonly isBanned: (userId: string) => Effect.Effect<boolean, DatabaseError>
}

export class Ban extends ServiceMap.Service<Ban, BanShape>()("eforum/Ban") {
  public static readonly layer = Layer.effect(
    Ban,
    Effect.gen(function* () {
      const db = yield* Database

      return Ban.of({
        ban: (userId, bannedBy, reason) =>
          Effect.gen(function* () {
            if (userId === bannedBy) {
              return yield* new BanError({reason: "self_ban", message: "Cannot ban yourself"})
            }

            const existing = yield* db(drizzle =>
              drizzle
                .select({id: schema.user_bans.id})
                .from(schema.user_bans)
                .where(eq(schema.user_bans.user_id, userId))
                .limit(1)
            )
            if (existing.length > 0) {
              return yield* new BanError({
                reason: "already_banned",
                message: "User is already banned",
              })
            }

            yield* db(drizzle =>
              drizzle
                .insert(schema.user_bans)
                .values({user_id: userId, banned_by: bannedBy, reason: reason ?? null})
            )

            // Revoke all active sessions
            yield* db(drizzle =>
              drizzle.delete(schema.sessions).where(eq(schema.sessions.userId, userId))
            )
          }),

        unban: userId =>
          Effect.gen(function* () {
            const existing = yield* db(drizzle =>
              drizzle
                .select({id: schema.user_bans.id})
                .from(schema.user_bans)
                .where(eq(schema.user_bans.user_id, userId))
                .limit(1)
            )
            if (existing.length === 0) {
              return yield* new BanError({reason: "not_found", message: "User is not banned"})
            }
            yield* db(drizzle =>
              drizzle.delete(schema.user_bans).where(eq(schema.user_bans.user_id, userId))
            )
          }),

        isBanned: userId =>
          db(drizzle =>
            drizzle
              .select({id: schema.user_bans.id})
              .from(schema.user_bans)
              .where(eq(schema.user_bans.user_id, userId))
              .limit(1)
          ).pipe(Effect.map(rows => rows.length > 0)),
      })
    })
  )
}

export class BanError extends Schema.TaggedErrorClass<BanError>()("BanError", {
  reason: Schema.Literals(["not_found", "already_banned", "self_ban"]),
  message: Schema.String,
}) {}
