import {Effect, Layer, ServiceMap} from "effect"
import {and, desc, eq, inArray, lt, sql} from "drizzle-orm"

import type {NotificationType} from "../../enums"
import {Database, DatabaseError, schema} from "../database"
import type {NotificationInfo} from "./types"

export {NotificationError} from "./errors"
export type {NotificationInfo} from "./types"

interface NotificationShape {
  readonly send: (
    userId: string,
    data: {
      type: NotificationType
      actorId?: string
      target?: string
      targetId?: string
      content: string
    }
  ) => Effect.Effect<void, DatabaseError>
  readonly list: (
    userId: string,
    opts?: {unreadOnly?: boolean; cursor?: string; limit?: number}
  ) => Effect.Effect<{data: NotificationInfo[]; cursor: string | null}, DatabaseError>
  readonly markRead: (userId: string, ids: string[]) => Effect.Effect<void, DatabaseError>
  readonly markAllRead: (userId: string) => Effect.Effect<void, DatabaseError>
  readonly unreadCount: (userId: string) => Effect.Effect<number, DatabaseError>
}

export class Notification extends ServiceMap.Service<Notification, NotificationShape>()(
  "eforum/Notification"
) {
  public static readonly layer = Layer.effect(
    Notification,
    Effect.gen(function* () {
      const db = yield* Database

      return Notification.of({
        send: (userId, data) =>
          db(drizzle =>
            drizzle
              .insert(schema.notifications)
              .values({
                user_id: userId,
                type: data.type,
                actor_id: data.actorId ?? null,
                target: data.target ?? null,
                target_id: data.targetId ?? null,
                content: data.content,
              })
          ).pipe(Effect.asVoid),

        list: (userId, opts) =>
          Effect.gen(function* () {
            const limit = opts?.limit ?? 20
            const conditions = [eq(schema.notifications.user_id, userId)]

            if (opts?.unreadOnly) {
              conditions.push(eq(schema.notifications.is_read, false))
            }
            if (opts?.cursor) {
              conditions.push(lt(schema.notifications.created_at, Number(opts.cursor)))
            }

            const rows = yield* db(drizzle =>
              drizzle
                .select({
                  id: schema.notifications.id,
                  type: schema.notifications.type,
                  actorId: schema.notifications.actor_id,
                  target: schema.notifications.target,
                  targetId: schema.notifications.target_id,
                  content: schema.notifications.content,
                  isRead: schema.notifications.is_read,
                  createdAt: schema.notifications.created_at,
                })
                .from(schema.notifications)
                .where(and(...conditions))
                .orderBy(desc(schema.notifications.created_at))
                .limit(limit + 1)
            )

            const hasMore = rows.length > limit
            const data = hasMore ? rows.slice(0, limit) : rows
            const cursor = hasMore ? String(data[data.length - 1].createdAt) : null

            return {data: data as NotificationInfo[], cursor}
          }),

        markRead: (userId, ids) =>
          db(drizzle =>
            drizzle
              .update(schema.notifications)
              .set({is_read: true})
              .where(
                and(eq(schema.notifications.user_id, userId), inArray(schema.notifications.id, ids))
              )
          ).pipe(Effect.asVoid),

        markAllRead: userId =>
          db(drizzle =>
            drizzle
              .update(schema.notifications)
              .set({is_read: true})
              .where(
                and(
                  eq(schema.notifications.user_id, userId),
                  eq(schema.notifications.is_read, false)
                )
              )
          ).pipe(Effect.asVoid),

        unreadCount: userId =>
          Effect.gen(function* () {
            const rows = yield* db(drizzle =>
              drizzle
                .select({count: sql<number>`count(*)`})
                .from(schema.notifications)
                .where(
                  and(
                    eq(schema.notifications.user_id, userId),
                    eq(schema.notifications.is_read, false)
                  )
                )
            )
            return rows[0].count
          }),
      })
    })
  )
}
