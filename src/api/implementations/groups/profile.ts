import {Effect} from "effect"
import {HttpApiBuilder, HttpApiError} from "effect/unstable/httpapi"
import {eq, sql} from "drizzle-orm"

import {Database, schema} from "../../../services/database"
import {Points} from "../../../services/points"
import {Profile} from "../../../services/profile"
import {Api} from "../../interfaces"
import {CurrentSession} from "../../interfaces/middlewares/auth"
import {databaseErrors} from "../errors"

export const ProfileGroup = HttpApiBuilder.group(Api, "Profile", handlers =>
  Effect.gen(function* () {
    const profile = yield* Profile
    const db = yield* Database
    const points = yield* Points

    const fetchExtra = (userId: string) =>
      Effect.gen(function* () {
        const userRows = yield* db(drizzle =>
          drizzle
            .select({name: schema.users.name, createdAt: schema.users.createdAt})
            .from(schema.users)
            .where(eq(schema.users.id, userId))
            .limit(1)
        )

        const pointBalance = yield* points
          .getBalance(userId)
          .pipe(Effect.catchTag("DatabaseError", () => Effect.succeed({totalPoints: 0, level: 1})))

        const [postCountRows, commentCountRows] = yield* Effect.all([
          db(drizzle =>
            drizzle
              .select({count: sql<number>`count(*)`})
              .from(schema.posts)
              .where(eq(schema.posts.user_id, userId))
          ),
          db(drizzle =>
            drizzle
              .select({count: sql<number>`count(*)`})
              .from(schema.comments)
              .where(eq(schema.comments.user_id, userId))
          ),
        ])

        const user = userRows[0]
        return {
          username: user?.name ?? "",
          postCount: postCountRows[0].count,
          commentCount: commentCountRows[0].count,
          points: pointBalance.totalPoints,
          level: pointBalance.level,
          createdAt: user
            ? user.createdAt instanceof Date
              ? user.createdAt.getTime()
              : Number(user.createdAt)
            : 0,
        }
      })

    return handlers
      .handle("getMyProfile", () =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession
          const p = yield* profile.getOrCreate(userId)
          const extra = yield* fetchExtra(userId)
          return {
            id: p.userId,
            username: extra.username,
            displayName: p.displayName,
            avatarUrl: p.avatarUrl,
            bio: p.bio,
            signature: p.signature,
            postCount: extra.postCount,
            commentCount: extra.commentCount,
            points: extra.points,
            level: extra.level,
            createdAt: extra.createdAt,
          }
        }).pipe(Effect.catchTags(databaseErrors))
      )
      .handle("updateProfile", ({payload}) =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession
          return yield* profile.update(userId, {
            ...(payload.displayName !== undefined && {displayName: payload.displayName}),
            ...(payload.avatarUrl !== undefined && {avatarUrl: payload.avatarUrl}),
            ...(payload.bio !== undefined && {bio: payload.bio}),
            ...(payload.signature !== undefined && {signature: payload.signature}),
          })
        }).pipe(Effect.catchTags(databaseErrors))
      )
      .handle("getProfile", ({params}) =>
        Effect.gen(function* () {
          const p = yield* profile.get(params.userId)
          const extra = yield* fetchExtra(params.userId)
          return {
            id: p.userId,
            username: extra.username,
            displayName: p.displayName,
            avatarUrl: p.avatarUrl,
            bio: p.bio,
            signature: p.signature,
            postCount: extra.postCount,
            commentCount: extra.commentCount,
            points: extra.points,
            level: extra.level,
            createdAt: extra.createdAt,
          }
        }).pipe(
          Effect.catchTags({
            ProfileError: () => Effect.fail(new HttpApiError.NotFound()),
            DatabaseError: () => Effect.fail(new HttpApiError.InternalServerError()),
          })
        )
      )
  })
)
