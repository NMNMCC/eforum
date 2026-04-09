import {Effect, Layer, ServiceMap} from "effect"
import {eq} from "drizzle-orm"

import {Database, DatabaseError, schema} from "../database"
import {ProfileError} from "./errors"
import type {ProfileInfo} from "./types"

export {ProfileError} from "./errors"
export type {ProfileInfo} from "./types"

interface ProfileShape {
  readonly get: (userId: string) => Effect.Effect<ProfileInfo, ProfileError | DatabaseError>
  readonly update: (
    userId: string,
    updates: {displayName?: string; avatarUrl?: string; bio?: string; signature?: string}
  ) => Effect.Effect<void, DatabaseError>
  readonly getOrCreate: (userId: string) => Effect.Effect<ProfileInfo, DatabaseError>
}

export class Profile extends ServiceMap.Service<Profile, ProfileShape>()("eforum/Profile") {
  public static readonly layer = Layer.effect(
    Profile,
    Effect.gen(function* () {
      const db = yield* Database

      return Profile.of({
        get: userId =>
          Effect.gen(function* () {
            const rows = yield* db(drizzle =>
              drizzle
                .select({
                  userId: schema.user_profiles.user_id,
                  displayName: schema.user_profiles.display_name,
                  avatarUrl: schema.user_profiles.avatar_url,
                  bio: schema.user_profiles.bio,
                  signature: schema.user_profiles.signature,
                })
                .from(schema.user_profiles)
                .where(eq(schema.user_profiles.user_id, userId))
                .limit(1)
            )
            if (rows.length === 0) {
              return yield* new ProfileError({reason: "not_found", message: "Profile not found"})
            }
            return rows[0]
          }),

        update: (userId, updates) =>
          db(drizzle =>
            drizzle
              .update(schema.user_profiles)
              .set({
                ...(updates.displayName !== undefined && {display_name: updates.displayName}),
                ...(updates.avatarUrl !== undefined && {avatar_url: updates.avatarUrl}),
                ...(updates.bio !== undefined && {bio: updates.bio}),
                ...(updates.signature !== undefined && {signature: updates.signature}),
              })
              .where(eq(schema.user_profiles.user_id, userId))
          ).pipe(Effect.asVoid),

        getOrCreate: userId =>
          Effect.gen(function* () {
            const rows = yield* db(drizzle =>
              drizzle
                .select({
                  userId: schema.user_profiles.user_id,
                  displayName: schema.user_profiles.display_name,
                  avatarUrl: schema.user_profiles.avatar_url,
                  bio: schema.user_profiles.bio,
                  signature: schema.user_profiles.signature,
                })
                .from(schema.user_profiles)
                .where(eq(schema.user_profiles.user_id, userId))
                .limit(1)
            )
            if (rows.length > 0) {
              return rows[0]
            }
            yield* db(drizzle => drizzle.insert(schema.user_profiles).values({user_id: userId}))
            return {userId, displayName: null, avatarUrl: null, bio: null, signature: null}
          }),
      })
    })
  )
}
