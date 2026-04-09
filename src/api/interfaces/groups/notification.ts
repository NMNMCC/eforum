import {Schema} from "effect"
import {HttpApiEndpoint, HttpApiGroup} from "effect/unstable/httpapi"

import {NotificationType} from "../../../enums"
import {AuthMiddleware} from "../middlewares/auth"

const NotificationResponse = Schema.Struct({
  id: Schema.String,
  type: NotificationType,
  title: Schema.String,
  content: Schema.String,
  sourceId: Schema.NullOr(Schema.String),
  isRead: Schema.Boolean,
  createdAt: Schema.Number,
})

export const NotificationGroup = HttpApiGroup.make("Notification")
  .add(
    HttpApiEndpoint.get("listNotifications", "/", {
      query: Schema.Struct({
        unreadOnly: Schema.optional(Schema.String),
        cursor: Schema.optional(Schema.String),
        limit: Schema.optional(Schema.NumberFromString),
      }),
      success: Schema.Struct({
        data: Schema.Array(NotificationResponse),
        cursor: Schema.NullOr(Schema.String),
      }),
    })
  )
  .add(
    HttpApiEndpoint.get("unreadCount", "/unread-count", {
      success: Schema.Struct({count: Schema.Number}),
    })
  )
  .add(
    HttpApiEndpoint.post("markRead", "/read", {
      payload: Schema.Struct({ids: Schema.Array(Schema.String).check(Schema.isMaxLength(100))}),
      success: Schema.Void,
    })
  )
  .add(HttpApiEndpoint.post("markAllRead", "/read-all", {success: Schema.Void}))
  .prefix("/api/notifications")
  .middleware(AuthMiddleware)
