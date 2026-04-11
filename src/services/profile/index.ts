import {Array, Data, Effect, Layer, Option, Schema, ServiceMap} from "effect"
import {eq} from "drizzle-orm"

import {Database, DatabaseError, schema} from "../database"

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
            return yield* Array.head(rows).pipe(
              Option.match({
                onNone: () =>
                  Effect.fail(
                    new ProfileError({reason: "not_found", message: "Profile not found"})
                  ),
                onSome: row => Effect.succeed(new ProfileInfo(row)),
              })
            )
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
            const found = Array.head(rows)
            if (Option.isSome(found)) {
              return new ProfileInfo(found.value)
            }
            yield* db(drizzle => drizzle.insert(schema.user_profiles).values({user_id: userId}))
            return new ProfileInfo({
              userId,
              displayName: null,
              avatarUrl: null,
              bio: null,
              signature: null,
            })
          }),
      })
    })
  )
}

export class ProfileInfo extends Data.Class<{
  readonly userId: string
  readonly displayName: string | null
  readonly avatarUrl: string | null
  readonly bio: string | null
  readonly signature: string | null
}> {}

export class ProfileError extends Schema.TaggedErrorClass<ProfileError>()("ProfileError", {
  reason: Schema.Literals(["not_found"]),
  message: Schema.String,
}) {}
