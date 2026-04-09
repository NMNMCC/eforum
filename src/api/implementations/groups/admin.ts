import {Effect} from "effect"
import {HttpApiBuilder, HttpApiError} from "effect/unstable/httpapi"
import {desc, eq, lt, sql} from "drizzle-orm"

import {Audit} from "../../../services/audit"
import {Ban} from "../../../services/ban"
import {SiteConfig} from "../../../services/config"
import {Database, schema} from "../../../services/database"
import {Moderation} from "../../../services/moderation"
import {Notification} from "../../../services/notification"
import {Role} from "../../../services/role"
import {Stats} from "../../../services/stats"
import {Api} from "../../interfaces"
import {CurrentSession} from "../../interfaces/middlewares/auth"
import {databaseErrors} from "../errors"

export const AdminGroup = HttpApiBuilder.group(Api, "Admin", handlers =>
  Effect.gen(function* () {
    const moderation = yield* Moderation
    const stats = yield* Stats
    const audit = yield* Audit
    const siteConfig = yield* SiteConfig
    const role = yield* Role
    const ban = yield* Ban
    yield* Notification
    const db = yield* Database

    return handlers
      .handle("listReports", ({query}) =>
        Effect.gen(function* () {
          const result = yield* moderation.listReports({
            ...(query.status !== undefined && {status: query.status}),
            ...(query.cursor !== undefined && {cursor: query.cursor}),
            ...(query.limit !== undefined && {limit: query.limit}),
          })
          return {
            data: result.data.map(r => ({
              id: r.id,
              target: r.target,
              targetId: r.targetId,
              reporterId: r.reporterId,
              reporterName: r.reporterName,
              reason: r.reason,
              status: r.status,
              resolvedBy: r.resolvedBy,
              createdAt: r.createdAt,
              resolvedAt: r.resolvedAt,
            })),
            cursor: result.cursor,
          }
        }).pipe(Effect.catchTags(databaseErrors))
      )
      .handle("resolveReport", ({params, payload}) =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession

          yield* moderation.resolveReport(
            userId,
            params.id,
            payload.action as "resolved" | "dismissed"
          )
        }).pipe(
          Effect.catchTags({
            ModerationError: () => Effect.fail(new HttpApiError.BadRequest()),
            ...databaseErrors,
          })
        )
      )
      .handle("listUsers", ({query}) =>
        Effect.gen(function* () {
          const limit = query.limit !== undefined ? query.limit : 20
          const conditions = []

          if (query.cursor !== undefined) {
            conditions.push(lt(schema.users.id, query.cursor))
          }

          const where =
            conditions.length > 0 ? conditions.reduce((acc, c) => (acc ? acc : c)) : undefined

          const rows = yield* db(drizzle =>
            drizzle
              .select({
                id: schema.users.id,
                name: schema.users.name,
                createdAt: schema.users.createdAt,
                displayName: schema.user_profiles.display_name,
                banId: schema.user_bans.id,
                postCount: sql<number>`(select count(*) from posts where user_id = ${schema.users.id})`,
                commentCount: sql<number>`(select count(*) from comments where user_id = ${schema.users.id})`,
                role: sql<string>`coalesce(
                  (select role from user_roles where user_id = ${schema.users.id} and role = 'admin' limit 1),
                  (select role from user_roles where user_id = ${schema.users.id} and role = 'moderator' limit 1),
                  'user'
                )`,
              })
              .from(schema.users)
              .leftJoin(schema.user_profiles, eq(schema.users.id, schema.user_profiles.user_id))
              .leftJoin(schema.user_bans, eq(schema.users.id, schema.user_bans.user_id))
              .where(where)
              .orderBy(desc(schema.users.createdAt))
              .limit(limit + 1)
          )

          const hasMore = rows.length > limit
          const items = hasMore ? rows.slice(0, limit) : rows
          const cursor = hasMore ? items[items.length - 1].id : null

          const data = items.map(u => ({
            id: u.id,
            username: u.name,
            displayName: u.displayName,
            role: u.role as "admin" | "moderator" | "user",
            isBanned: u.banId !== null,
            postCount: u.postCount,
            commentCount: u.commentCount,
            createdAt: u.createdAt instanceof Date ? u.createdAt.getTime() : Number(u.createdAt),
          }))

          return {data, cursor}
        }).pipe(Effect.catchTags(databaseErrors))
      )
      .handle("banUser", ({params, payload}) =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession

          yield* ban.ban(params.id, userId, payload.reason)
          yield* moderation.logAction(userId, {
            action: "ban",
            target: "user",
            targetId: params.id,
            ...(payload.reason !== undefined && {reason: payload.reason}),
          })
        }).pipe(
          Effect.catchTags({
            BanError: () => Effect.fail(new HttpApiError.BadRequest()),
            ...databaseErrors,
          })
        )
      )
      .handle("unbanUser", ({params, payload}) =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession

          yield* ban.unban(params.id)
          yield* moderation.logAction(userId, {
            action: "unban",
            target: "user",
            targetId: params.id,
            ...(payload.reason !== undefined && {reason: payload.reason}),
          })
        }).pipe(
          Effect.catchTags({
            BanError: () => Effect.fail(new HttpApiError.BadRequest()),
            ...databaseErrors,
          })
        )
      )
      .handle("assignRole", ({params, payload}) =>
        Effect.gen(function* () {
          const sectionId = payload.sectionId
          yield* role.assign(
            params.id,
            payload.role,
            ...(sectionId !== undefined ? ([sectionId] as const) : ([] as const))
          )
        }).pipe(
          Effect.catchTags({
            RoleError: () => Effect.fail(new HttpApiError.BadRequest()),
            ...databaseErrors,
          })
        )
      )
      .handle("getStats", () =>
        Effect.gen(function* () {
          const daily = yield* stats.daily()

          const [totalUsers, totalPosts, totalComments, pendingReports] = yield* Effect.all([
            db(d => d.select({count: sql<number>`count(*)`}).from(schema.users)),
            db(d =>
              d
                .select({count: sql<number>`count(*)`})
                .from(schema.posts)
                .where(eq(schema.posts.status, "active"))
            ),
            db(d => d.select({count: sql<number>`count(*)`}).from(schema.comments)),
            db(d =>
              d
                .select({count: sql<number>`count(*)`})
                .from(schema.reports)
                .where(eq(schema.reports.status, "pending"))
            ),
          ])

          return {
            totalUsers: totalUsers[0].count,
            totalPosts: totalPosts[0].count,
            totalComments: totalComments[0].count,
            activeUsersToday: daily.activeUsers,
            newPostsToday: daily.newPosts,
            newCommentsToday: daily.newComments,
            pendingReports: pendingReports[0].count,
          }
        }).pipe(Effect.catchTags(databaseErrors))
      )
      .handle("getAudit", ({query}) =>
        Effect.gen(function* () {
          const limit = query.limit !== undefined ? query.limit : 50
          const entries = yield* audit.query({
            ...(query.cursor !== undefined && {cursor: query.cursor}),
            limit: limit + 1,
          })
          const hasMore = entries.length > limit
          const items = hasMore ? entries.slice(0, limit) : entries
          const cursor = hasMore ? items[items.length - 1].id : null
          const data = items.map(e => ({
            id: e.id,
            actorId: e.actorId,
            actorName: e.actorName,
            action: e.action as
              | "delete"
              | "lock"
              | "unlock"
              | "pin"
              | "unpin"
              | "ban"
              | "unban"
              | "warn",
            targetId: e.resourceId ?? "",
            reason: e.metadata,
            createdAt: e.createdAt,
          }))
          return {data, cursor}
        }).pipe(Effect.catchTags(databaseErrors))
      )
      .handle("getConfig", () =>
        Effect.gen(function* () {
          return yield* siteConfig.getAll()
        }).pipe(Effect.catchTags(databaseErrors))
      )
      .handle("updateConfig", ({payload}) =>
        Effect.gen(function* () {
          yield* siteConfig.set(payload.key, payload.value)
        }).pipe(Effect.catchTags(databaseErrors))
      )
      .handle("listAnnouncements", () =>
        Effect.gen(function* () {
          const rows = yield* db(drizzle =>
            drizzle
              .select({
                id: schema.announcements.id,
                title: schema.announcements.title,
                content: schema.announcements.content,
                authorId: schema.announcements.author_id,
                createdAt: schema.announcements.createdAt,
                authorName: sql<string>`coalesce(${schema.user_profiles.display_name}, ${schema.users.name})`,
              })
              .from(schema.announcements)
              .leftJoin(schema.users, eq(schema.announcements.author_id, schema.users.id))
              .leftJoin(
                schema.user_profiles,
                eq(schema.announcements.author_id, schema.user_profiles.user_id)
              )
              .orderBy(desc(schema.announcements.createdAt))
          )
          return rows.map(r => ({
            id: r.id,
            title: r.title,
            content: r.content,
            authorId: r.authorId ?? "",
            authorName: r.authorName ?? "",
            createdAt: r.createdAt instanceof Date ? r.createdAt.getTime() : Number(r.createdAt),
          }))
        }).pipe(Effect.catchTags(databaseErrors))
      )
      .handle("createAnnouncement", ({payload}) =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession

          const rows = yield* db(drizzle =>
            drizzle
              .insert(schema.announcements)
              .values({author_id: userId, title: payload.title, content: payload.content})
              .returning({id: schema.announcements.id})
          )
          return {id: rows[0].id}
        }).pipe(Effect.catchTags(databaseErrors))
      )
      .handle("listBannedWords", () =>
        Effect.gen(function* () {
          return yield* db(drizzle =>
            drizzle
              .select({id: schema.banned_words.id, word: schema.banned_words.word})
              .from(schema.banned_words)
          )
        }).pipe(Effect.catchTags(databaseErrors))
      )
      .handle("addBannedWord", ({payload}) =>
        Effect.gen(function* () {
          const rows = yield* db(drizzle =>
            drizzle
              .insert(schema.banned_words)
              .values({word: payload.word})
              .returning({id: schema.banned_words.id})
          )
          return {id: rows[0].id}
        }).pipe(Effect.catchTags(databaseErrors))
      )
      .handle("removeBannedWord", ({params}) =>
        Effect.gen(function* () {
          yield* db(drizzle =>
            drizzle.delete(schema.banned_words).where(eq(schema.banned_words.id, params.id))
          )
        }).pipe(Effect.catchTags(databaseErrors))
      )
  })
)
