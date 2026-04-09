import {Schema} from "effect"
import {HttpApiEndpoint, HttpApiError, HttpApiGroup} from "effect/unstable/httpapi"

import {ModerationAction, ReportStatus, ReportTarget, Role} from "../../../enums"
import {AdminMiddleware} from "../middlewares/admin"

const ReportResponse = Schema.Struct({
  id: Schema.String,
  target: ReportTarget,
  targetId: Schema.String,
  reporterId: Schema.String,
  reporterName: Schema.String,
  reason: Schema.String,
  status: ReportStatus,
  resolvedBy: Schema.NullOr(Schema.String),
  createdAt: Schema.Number,
  resolvedAt: Schema.NullOr(Schema.Number),
})

const AdminUserResponse = Schema.Struct({
  id: Schema.String,
  username: Schema.String,
  displayName: Schema.NullOr(Schema.String),
  role: Role,
  isBanned: Schema.Boolean,
  postCount: Schema.Number,
  commentCount: Schema.Number,
  createdAt: Schema.Number,
})

const StatsResponse = Schema.Struct({
  totalUsers: Schema.Number,
  totalPosts: Schema.Number,
  totalComments: Schema.Number,
  activeUsersToday: Schema.Number,
  newPostsToday: Schema.Number,
  newCommentsToday: Schema.Number,
  pendingReports: Schema.Number,
})

const AuditLogEntry = Schema.Struct({
  id: Schema.String,
  actorId: Schema.String,
  actorName: Schema.String,
  action: ModerationAction,
  targetId: Schema.String,
  reason: Schema.NullOr(Schema.String),
  createdAt: Schema.Number,
})

const AnnouncementResponse = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  content: Schema.String,
  authorId: Schema.String,
  authorName: Schema.String,
  createdAt: Schema.Number,
})

export const AdminGroup = HttpApiGroup.make("Admin")
  .add(
    HttpApiEndpoint.get("listReports", "/reports", {
      query: Schema.Struct({
        status: Schema.optional(Schema.String),
        cursor: Schema.optional(Schema.String),
        limit: Schema.optional(Schema.NumberFromString),
      }),
      success: Schema.Struct({
        data: Schema.Array(ReportResponse),
        cursor: Schema.NullOr(Schema.String),
      }),
      error: HttpApiError.Forbidden,
    })
  )
  .add(
    HttpApiEndpoint.post("resolveReport", "/reports/:id/resolve", {
      params: Schema.Struct({id: Schema.String}),
      payload: Schema.Struct({action: Schema.Literals(["resolved", "dismissed"])}),
      success: Schema.Void,
      error: HttpApiError.Forbidden,
    })
  )
  .add(
    HttpApiEndpoint.get("listUsers", "/users", {
      query: Schema.Struct({
        cursor: Schema.optional(Schema.String),
        limit: Schema.optional(Schema.NumberFromString),
      }),
      success: Schema.Struct({
        data: Schema.Array(AdminUserResponse),
        cursor: Schema.NullOr(Schema.String),
      }),
      error: HttpApiError.Forbidden,
    })
  )
  .add(
    HttpApiEndpoint.post("banUser", "/users/:id/ban", {
      params: Schema.Struct({id: Schema.String}),
      payload: Schema.Struct({reason: Schema.optional(Schema.String)}),
      success: Schema.Void,
      error: HttpApiError.Forbidden,
    })
  )
  .add(
    HttpApiEndpoint.post("unbanUser", "/users/:id/unban", {
      params: Schema.Struct({id: Schema.String}),
      payload: Schema.Struct({reason: Schema.optional(Schema.String)}),
      success: Schema.Void,
      error: HttpApiError.Forbidden,
    })
  )
  .add(
    HttpApiEndpoint.post("assignRole", "/users/:id/role", {
      params: Schema.Struct({id: Schema.String}),
      payload: Schema.Struct({role: Role, sectionId: Schema.optional(Schema.String)}),
      success: Schema.Void,
      error: HttpApiError.Forbidden,
    })
  )
  .add(
    HttpApiEndpoint.get("getStats", "/stats", {
      success: StatsResponse,
      error: HttpApiError.Forbidden,
    })
  )
  .add(
    HttpApiEndpoint.get("getAudit", "/audit", {
      query: Schema.Struct({
        cursor: Schema.optional(Schema.String),
        limit: Schema.optional(Schema.NumberFromString),
      }),
      success: Schema.Struct({
        data: Schema.Array(AuditLogEntry),
        cursor: Schema.NullOr(Schema.String),
      }),
      error: HttpApiError.Forbidden,
    })
  )
  .add(
    HttpApiEndpoint.get("getConfig", "/config", {
      success: Schema.Array(Schema.Struct({key: Schema.String, value: Schema.String})),
      error: HttpApiError.Forbidden,
    })
  )
  .add(
    HttpApiEndpoint.patch("updateConfig", "/config", {
      payload: Schema.Struct({
        key: Schema.String.check(Schema.isMinLength(1)).check(Schema.isMaxLength(255)),
        value: Schema.String.check(Schema.isMinLength(1)).check(Schema.isMaxLength(255)),
      }),
      success: Schema.Void,
      error: HttpApiError.Forbidden,
    })
  )
  .add(
    HttpApiEndpoint.get("listAnnouncements", "/announcements", {
      success: Schema.Array(AnnouncementResponse),
      error: HttpApiError.Forbidden,
    })
  )
  .add(
    HttpApiEndpoint.post("createAnnouncement", "/announcements", {
      payload: Schema.Struct({
        title: Schema.String.check(Schema.isMinLength(1)).check(Schema.isMaxLength(200)),
        content: Schema.String.check(Schema.isMinLength(1)).check(Schema.isMaxLength(10000)),
      }),
      success: Schema.Struct({id: Schema.String}),
      error: HttpApiError.Forbidden,
    })
  )
  .add(
    HttpApiEndpoint.get("listBannedWords", "/banned-words", {
      success: Schema.Array(Schema.Struct({id: Schema.String, word: Schema.String})),
      error: HttpApiError.Forbidden,
    })
  )
  .add(
    HttpApiEndpoint.post("addBannedWord", "/banned-words", {
      payload: Schema.Struct({
        word: Schema.String.check(Schema.isMinLength(1)).check(Schema.isMaxLength(50)),
      }),
      success: Schema.Struct({id: Schema.String}),
      error: HttpApiError.Forbidden,
    })
  )
  .add(
    HttpApiEndpoint.delete("removeBannedWord", "/banned-words/:id", {
      params: Schema.Struct({id: Schema.String}),
      success: Schema.Void,
      error: HttpApiError.Forbidden,
    })
  )
  .prefix("/api/admin")
  .middleware(AdminMiddleware)
