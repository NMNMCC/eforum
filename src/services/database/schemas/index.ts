import {sql} from "drizzle-orm"
import {index, integer, primaryKey, sqliteTable, text, uniqueIndex} from "drizzle-orm/sqlite-core"
import {v7} from "uuid"

import {
  AclRoleType,
  AclSubjectType,
  AttachmentCategory,
  AttachmentTarget,
  CommentStatus,
  ModerationAction,
  NotificationType,
  PointAction,
  PostStatus,
  ReportStatus,
  ReportTarget,
  VoteTarget,
  VoteType,
} from "../../../enums"
import {audition, uuid} from "./_"
import {users} from "./auth"

export * from "./auth"
export {
  AclRoleType,
  AclSubjectType,
  AttachmentCategory,
  AttachmentTarget,
  CommentStatus,
  ModerationAction,
  NotificationType,
  PointAction,
  PostStatus,
  ReportStatus,
  ReportTarget,
  VoteTarget,
  VoteType,
}

export const user_bans = sqliteTable("user_bans", {
  id: uuid().primaryKey().$default(v7),
  user_id: text()
    .notNull()
    .references(() => users.id, {onDelete: "cascade"})
    .unique(),
  reason: text(),
  banned_by: text()
    .notNull()
    .references(() => users.id),
  ...audition,
})

export const user_profiles = sqliteTable("user_profiles", {
  user_id: text()
    .primaryKey()
    .references(() => users.id, {onDelete: "cascade"}),
  display_name: text(),
  avatar_url: text(),
  bio: text(),
  signature: text(),
  ...audition,
})

// ── ACL tables ──

export const acl_groups = sqliteTable("acl_groups", {
  id: uuid().primaryKey().$default(v7),
  name: text().notNull().unique(),
  description: text(),
  is_system: integer({mode: "boolean"}).notNull().default(false),
  sort_order: integer().notNull().default(0),
  ...audition,
})

export const acl_user_groups = sqliteTable(
  "acl_user_groups",
  {
    user_id: text()
      .notNull()
      .references(() => users.id, {onDelete: "cascade"}),
    group_id: uuid()
      .notNull()
      .references(() => acl_groups.id, {onDelete: "cascade"}),
    ...audition,
  },
  t => [primaryKey({columns: [t.user_id, t.group_id]})]
)

export const acl_roles = sqliteTable("acl_roles", {
  id: uuid().primaryKey().$default(v7),
  name: text().notNull().unique(),
  description: text(),
  role_type: text({enum: AclRoleType.literals}).notNull(),
  is_system: integer({mode: "boolean"}).notNull().default(false),
  sort_order: integer().notNull().default(0),
  ...audition,
})

export const acl_role_permissions = sqliteTable(
  "acl_role_permissions",
  {
    role_id: uuid()
      .notNull()
      .references(() => acl_roles.id, {onDelete: "cascade"}),
    permission: text().notNull(),
    setting: integer().notNull(), // 1 = ALLOW, -1 = NEVER
  },
  t => [primaryKey({columns: [t.role_id, t.permission]})]
)

export const acl_entries = sqliteTable(
  "acl_entries",
  {
    id: uuid().primaryKey().$default(v7),
    subject_type: text({enum: AclSubjectType.literals}).notNull(),
    subject_id: text().notNull(),
    section_id: uuid().references(() => sections.id),
    role_id: uuid().references(() => acl_roles.id, {onDelete: "cascade"}),
    permission: text(),
    setting: integer(), // 1 = ALLOW, -1 = NEVER
    ...audition,
  },
  t => [
    index("acl_entries_subject_idx").on(t.subject_type, t.subject_id),
    index("acl_entries_section_idx").on(t.section_id),
    uniqueIndex("acl_entries_role_unique_idx").on(
      t.subject_type,
      t.subject_id,
      t.section_id,
      t.role_id
    ),
    uniqueIndex("acl_entries_perm_unique_idx").on(
      t.subject_type,
      t.subject_id,
      t.section_id,
      t.permission
    ),
  ]
)

export const sections = sqliteTable(
  "sections",
  {
    id: uuid().primaryKey().$default(v7),
    parent_id: uuid().references((): any => sections.id),
    name: text().notNull(),
    description: text(),
    sort_order: integer().notNull().default(0),
    rules: text(),
    post_count: integer().notNull().default(0),
    ...audition,
  },
  t => [index("sections_parent_sort_idx").on(t.parent_id, t.sort_order)]
)

export const posts = sqliteTable(
  "posts",
  {
    id: uuid().primaryKey().$default(v7),
    user_id: text()
      .notNull()
      .references(() => users.id, {onDelete: "cascade"}),
    section_id: uuid()
      .notNull()
      .references(() => sections.id, {onDelete: "cascade"}),
    title: text().notNull(),
    content: text().notNull(),
    status: text({enum: PostStatus.literals}).notNull().default("active"),
    is_pinned: integer({mode: "boolean"}).notNull().default(false),
    vote_score: integer().notNull().default(0),
    comment_count: integer().notNull().default(0),
    view_count: integer().notNull().default(0),
    last_reply_at: integer(),
    ...audition,
  },
  t => [
    index("posts_section_pinned_created_idx").on(t.section_id, t.is_pinned, t.createdAt),
    index("posts_user_created_idx").on(t.user_id, t.createdAt),
    index("posts_status_created_idx").on(t.status, t.createdAt),
  ]
)

export const post_drafts = sqliteTable("post_drafts", {
  id: uuid().primaryKey().$default(v7),
  user_id: text()
    .notNull()
    .references(() => users.id, {onDelete: "cascade"}),
  section_id: uuid().references(() => sections.id),
  title: text(),
  content: text(),
  ...audition,
})

export const tags = sqliteTable("tags", {
  id: uuid().primaryKey().$default(v7),
  name: text().notNull().unique(),
  post_count: integer().notNull().default(0),
  ...audition,
})

export const link_post_tag = sqliteTable(
  "link_post_tag",
  {
    post_id: uuid()
      .notNull()
      .references(() => posts.id, {onDelete: "cascade"}),
    tag_id: uuid()
      .notNull()
      .references(() => tags.id, {onDelete: "cascade"}),
  },
  t => [primaryKey({columns: [t.post_id, t.tag_id]})]
)

export const extension_groups = sqliteTable("extension_groups", {
  id: uuid().primaryKey().$default(v7),
  name: text().notNull().unique(),
  category: text({enum: AttachmentCategory.literals}).notNull().default("none"),
  allow_group: integer({mode: "boolean"}).notNull().default(true),
  max_filesize: integer().notNull().default(0),
  ...audition,
})

export const extensions = sqliteTable(
  "extensions",
  {
    id: uuid().primaryKey().$default(v7),
    group_id: uuid()
      .notNull()
      .references(() => extension_groups.id, {onDelete: "cascade"}),
    extension: text().notNull(),
  },
  t => [
    uniqueIndex("extensions_ext_unique_idx").on(t.extension),
    index("extensions_group_idx").on(t.group_id),
  ]
)

export const attachments = sqliteTable(
  "attachments",
  {
    id: uuid().primaryKey().$default(v7),
    user_id: text()
      .notNull()
      .references(() => users.id, {onDelete: "cascade"}),
    target: text({enum: AttachmentTarget.literals}),
    target_id: uuid(),
    filename: text().notNull(),
    extension: text().notNull(),
    content_type: text().notNull(),
    size: integer().notNull(),
    key: text().notNull(),
    group_id: uuid().references(() => extension_groups.id, {onDelete: "set null"}),
    is_orphan: integer({mode: "boolean"}).notNull().default(true),
    download_count: integer().notNull().default(0),
    has_thumbnail: integer({mode: "boolean"}).notNull().default(false),
    thumbnail_key: text(),
    ...audition,
  },
  t => [
    index("attachments_target_idx").on(t.target, t.target_id),
    index("attachments_user_created_idx").on(t.user_id, t.createdAt),
    index("attachments_orphan_created_idx").on(t.is_orphan, t.createdAt),
  ]
)

export const comments = sqliteTable(
  "comments",
  {
    id: uuid().primaryKey().$default(v7),
    post_id: uuid()
      .notNull()
      .references(() => posts.id, {onDelete: "cascade"}),
    user_id: text()
      .notNull()
      .references(() => users.id, {onDelete: "cascade"}),
    parent_id: uuid().references((): any => comments.id),
    content: text().notNull(),
    quote_id: uuid().references((): any => comments.id),
    floor: integer().notNull(),
    status: text({enum: CommentStatus.literals}).notNull().default("active"),
    vote_score: integer().notNull().default(0),
    ...audition,
  },
  t => [
    uniqueIndex("comments_post_floor_idx").on(t.post_id, t.floor),
    index("comments_user_created_idx").on(t.user_id, t.createdAt),
  ]
)

export const votes = sqliteTable(
  "votes",
  {
    id: uuid().primaryKey().$default(v7),
    user_id: text()
      .notNull()
      .references(() => users.id, {onDelete: "cascade"}),
    target: text({enum: VoteTarget.literals}).notNull(),
    target_id: uuid().notNull(),
    type: text({enum: VoteType.literals}).notNull(),
    ...audition,
  },
  t => [uniqueIndex("votes_user_target_idx").on(t.user_id, t.target, t.target_id)]
)

export const notifications = sqliteTable(
  "notifications",
  {
    id: uuid().primaryKey().$default(v7),
    user_id: text()
      .notNull()
      .references(() => users.id, {onDelete: "cascade"}),
    type: text({enum: NotificationType.literals}).notNull(),
    actor_id: text(),
    target: text(),
    target_id: uuid(),
    content: text().notNull(),
    is_read: integer({mode: "boolean"}).notNull().default(false),
    created_at: integer()
      .notNull()
      .default(sql`(unixepoch())`),
  },
  t => [index("notifications_user_read_created_idx").on(t.user_id, t.is_read, t.created_at)]
)

export const announcements = sqliteTable("announcements", {
  id: uuid().primaryKey().$default(v7),
  author_id: text().references(() => users.id, {onDelete: "set null"}),
  title: text().notNull(),
  content: text().notNull(),
  is_active: integer({mode: "boolean"}).notNull().default(true),
  ...audition,
})

export const reports = sqliteTable(
  "reports",
  {
    id: uuid().primaryKey().$default(v7),
    reporter_id: text()
      .notNull()
      .references(() => users.id, {onDelete: "cascade"}),
    target: text({enum: ReportTarget.literals}).notNull(),
    target_id: uuid().notNull(),
    reason: text().notNull(),
    status: text({enum: ReportStatus.literals}).notNull().default("pending"),
    resolved_by: text().references(() => users.id),
    resolved_at: integer(),
    ...audition,
  },
  t => [index("reports_status_created_idx").on(t.status, t.createdAt)]
)

export const banned_words = sqliteTable("banned_words", {
  id: uuid().primaryKey().$default(v7),
  word: text().notNull().unique(),
  ...audition,
})

export const moderation_logs = sqliteTable(
  "moderation_logs",
  {
    id: uuid().primaryKey().$default(v7),
    actor_id: text()
      .notNull()
      .references(() => users.id, {onDelete: "cascade"}),
    action: text({enum: ModerationAction.literals}).notNull(),
    target: text().notNull(),
    target_id: uuid().notNull(),
    reason: text(),
    created_at: integer()
      .notNull()
      .default(sql`(unixepoch())`),
  },
  t => [index("moderation_logs_target_idx").on(t.target, t.target_id)]
)

export const point_transactions = sqliteTable(
  "point_transactions",
  {
    id: uuid().primaryKey().$default(v7),
    user_id: text()
      .notNull()
      .references(() => users.id, {onDelete: "cascade"}),
    action: text({enum: PointAction.literals}).notNull(),
    points: integer().notNull(),
    reference_id: uuid(),
    created_at: integer()
      .notNull()
      .default(sql`(unixepoch())`),
  },
  t => [index("point_transactions_user_created_idx").on(t.user_id, t.created_at)]
)

export const user_points = sqliteTable("user_points", {
  user_id: text()
    .primaryKey()
    .references(() => users.id, {onDelete: "cascade"}),
  total_points: integer().notNull().default(0),
  level: integer().notNull().default(1),
  ...audition,
})

export const badges = sqliteTable("badges", {
  id: uuid().primaryKey().$default(v7),
  name: text().notNull().unique(),
  description: text(),
  icon: text(),
  criteria: text(),
  ...audition,
})

export const user_badges = sqliteTable(
  "user_badges",
  {
    user_id: text()
      .notNull()
      .references(() => users.id, {onDelete: "cascade"}),
    badge_id: uuid()
      .notNull()
      .references(() => badges.id, {onDelete: "cascade"}),
    awarded_at: integer()
      .notNull()
      .default(sql`(unixepoch())`),
  },
  t => [primaryKey({columns: [t.user_id, t.badge_id]})]
)

export const daily_stats = sqliteTable("daily_stats", {
  date: text().primaryKey(),
  new_users: integer().notNull().default(0),
  new_posts: integer().notNull().default(0),
  new_comments: integer().notNull().default(0),
  active_users: integer().notNull().default(0),
})

export const site_config = sqliteTable("site_config", {
  key: text().primaryKey(),
  value: text().notNull(),
  updated_at: integer()
    .notNull()
    .default(sql`(unixepoch())`),
})

export const audit_logs = sqliteTable(
  "audit_logs",
  {
    id: uuid().primaryKey().$default(v7),
    actor_id: text()
      .notNull()
      .references(() => users.id),
    action: text().notNull(),
    resource_type: text().notNull(),
    resource_id: text(),
    metadata: text(),
    created_at: integer()
      .notNull()
      .default(sql`(unixepoch())`),
  },
  t => [index("audit_logs_actor_created_idx").on(t.actor_id, t.created_at)]
)
