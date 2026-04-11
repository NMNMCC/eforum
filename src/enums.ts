import {Schema} from "effect"

export const PostStatus = Schema.Literals(["draft", "active", "locked", "deleted"])
export type PostStatus = typeof PostStatus.Type

export const CommentStatus = Schema.Literals(["active", "deleted"])
export type CommentStatus = typeof CommentStatus.Type

export const VoteTarget = Schema.Literals(["post", "comment"])
export type VoteTarget = typeof VoteTarget.Type

export const VoteType = Schema.Literals(["up", "down"])
export type VoteType = typeof VoteType.Type

export const AclSubjectType = Schema.Literals(["user", "group"])
export type AclSubjectType = typeof AclSubjectType.Type

export const AclRoleType = Schema.Literals(["s_", "m_", "a_", "u_"])
export type AclRoleType = typeof AclRoleType.Type

export const ReportStatus = Schema.Literals(["pending", "resolved", "dismissed"])
export type ReportStatus = typeof ReportStatus.Type

export const ReportTarget = Schema.Literals(["post", "comment", "user"])
export type ReportTarget = typeof ReportTarget.Type

export const NotificationType = Schema.Literals(["reply", "mention", "system", "report_resolved"])
export type NotificationType = typeof NotificationType.Type

export const ModerationAction = Schema.Literals([
  "delete",
  "lock",
  "unlock",
  "pin",
  "unpin",
  "ban",
  "unban",
  "warn",
])
export type ModerationAction = typeof ModerationAction.Type

export const PointAction = Schema.Literals([
  "post",
  "comment",
  "receive_vote",
  "daily_login",
  "badge",
  "penalty",
])
export type PointAction = typeof PointAction.Type

export const AttachmentTarget = Schema.Literals(["post", "comment"])
export type AttachmentTarget = typeof AttachmentTarget.Type

export const AttachmentCategory = Schema.Literals(["none", "image", "audio", "video"])
export type AttachmentCategory = typeof AttachmentCategory.Type
