import {Effect} from "effect"
import {HttpApiBuilder} from "effect/unstable/httpapi"

import {Notification} from "../../../services/notification"
import {Api} from "../../interfaces"
import {CurrentSession} from "../../interfaces/middlewares/auth"
import {databaseErrors} from "../errors"

export const NotificationGroup = HttpApiBuilder.group(Api, "Notification", handlers =>
  Effect.gen(function* () {
    const notification = yield* Notification

    return handlers
      .handle("listNotifications", ({query}) =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession
          const result = yield* notification.list(userId, {
            ...(query.unreadOnly !== undefined && {unreadOnly: Boolean(query.unreadOnly)}),
            ...(query.cursor !== undefined && {cursor: query.cursor}),
            ...(query.limit !== undefined && {limit: query.limit}),
          })
          return {
            data: result.data.map(n => ({
              id: n.id,
              type: n.type,
              title: "",
              content: n.content,
              sourceId: n.actorId,
              isRead: n.isRead,
              createdAt: n.createdAt,
            })),
            cursor: result.cursor,
          }
        }).pipe(Effect.catchTags(databaseErrors))
      )
      .handle("unreadCount", () =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession
          const count = yield* notification.unreadCount(userId)
          return {count}
        }).pipe(Effect.catchTags(databaseErrors))
      )
      .handle("markRead", ({payload}) =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession
          yield* notification.markRead(userId, [...payload.ids])
        }).pipe(Effect.catchTags(databaseErrors))
      )
      .handle("markAllRead", () =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession
          yield* notification.markAllRead(userId)
        }).pipe(Effect.catchTags(databaseErrors))
      )
  })
)
