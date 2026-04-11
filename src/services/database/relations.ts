import {defineRelations} from "drizzle-orm"

import * as schema from "./schemas"

export const relations = defineRelations(schema, r => ({
  users: {
    sessions: r.many.sessions({from: r.users.id, to: r.sessions.userId}),
    accounts: r.many.accounts({from: r.users.id, to: r.accounts.userId}),
    profile: r.one.user_profiles({from: r.users.id, to: r.user_profiles.user_id}),
    ban: r.one.user_bans({from: r.users.id, to: r.user_bans.user_id}),
    groups: r.many.acl_user_groups({from: r.users.id, to: r.acl_user_groups.user_id}),
    posts: r.many.posts({from: r.users.id, to: r.posts.user_id}),
    comments: r.many.comments({from: r.users.id, to: r.comments.user_id}),
    votes: r.many.votes({from: r.users.id, to: r.votes.user_id}),
    notifications: r.many.notifications({from: r.users.id, to: r.notifications.user_id}),
    reports: r.many.reports({from: r.users.id, to: r.reports.reporter_id}),
    point_transactions: r.many.point_transactions({
      from: r.users.id,
      to: r.point_transactions.user_id,
    }),
    points: r.one.user_points({from: r.users.id, to: r.user_points.user_id}),
    badges: r.many.user_badges({from: r.users.id, to: r.user_badges.user_id}),
  },
  sessions: {user: r.one.users({from: r.sessions.userId, to: r.users.id})},
  accounts: {user: r.one.users({from: r.accounts.userId, to: r.users.id})},
  user_profiles: {user: r.one.users({from: r.user_profiles.user_id, to: r.users.id})},
  acl_groups: {
    members: r.many.acl_user_groups({from: r.acl_groups.id, to: r.acl_user_groups.group_id}),
    entries: r.many.acl_entries({from: r.acl_groups.id, to: r.acl_entries.subject_id}),
  },
  acl_user_groups: {
    user: r.one.users({from: r.acl_user_groups.user_id, to: r.users.id}),
    group: r.one.acl_groups({from: r.acl_user_groups.group_id, to: r.acl_groups.id}),
  },
  acl_roles: {
    permissions: r.many.acl_role_permissions({
      from: r.acl_roles.id,
      to: r.acl_role_permissions.role_id,
    }),
    entries: r.many.acl_entries({from: r.acl_roles.id, to: r.acl_entries.role_id}),
  },
  acl_role_permissions: {
    role: r.one.acl_roles({from: r.acl_role_permissions.role_id, to: r.acl_roles.id}),
  },
  acl_entries: {
    role: r.one.acl_roles({from: r.acl_entries.role_id, to: r.acl_roles.id}),
    section: r.one.sections({from: r.acl_entries.section_id, to: r.sections.id}),
  },
  sections: {
    parent: r.one.sections({from: r.sections.parent_id, to: r.sections.id, alias: "parent"}),
    children: r.many.sections({from: r.sections.id, to: r.sections.parent_id, alias: "parent"}),
    posts: r.many.posts({from: r.sections.id, to: r.posts.section_id}),
    aclEntries: r.many.acl_entries({from: r.sections.id, to: r.acl_entries.section_id}),
  },
  posts: {
    user: r.one.users({from: r.posts.user_id, to: r.users.id}),
    section: r.one.sections({from: r.posts.section_id, to: r.sections.id}),
    comments: r.many.comments({from: r.posts.id, to: r.comments.post_id}),
    tags: r.many.tags({
      from: r.posts.id.through(r.link_post_tag.post_id),
      to: r.tags.id.through(r.link_post_tag.tag_id),
    }),
  },
  post_drafts: {
    user: r.one.users({from: r.post_drafts.user_id, to: r.users.id}),
    section: r.one.sections({from: r.post_drafts.section_id, to: r.sections.id}),
  },
  tags: {
    posts: r.many.posts({
      from: r.tags.id.through(r.link_post_tag.tag_id),
      to: r.posts.id.through(r.link_post_tag.post_id),
    }),
  },
  extension_groups: {
    extensions: r.many.extensions({from: r.extension_groups.id, to: r.extensions.group_id}),
  },
  extensions: {
    group: r.one.extension_groups({from: r.extensions.group_id, to: r.extension_groups.id}),
  },
  attachments: {
    user: r.one.users({from: r.attachments.user_id, to: r.users.id}),
    group: r.one.extension_groups({from: r.attachments.group_id, to: r.extension_groups.id}),
  },
  comments: {
    post: r.one.posts({from: r.comments.post_id, to: r.posts.id}),
    user: r.one.users({from: r.comments.user_id, to: r.users.id}),
    parent: r.one.comments({from: r.comments.parent_id, to: r.comments.id, alias: "parent"}),
    children: r.many.comments({from: r.comments.id, to: r.comments.parent_id, alias: "parent"}),
    quoted: r.one.comments({from: r.comments.quote_id, to: r.comments.id, alias: "quoted"}),
  },
  votes: {user: r.one.users({from: r.votes.user_id, to: r.users.id})},
  notifications: {user: r.one.users({from: r.notifications.user_id, to: r.users.id})},
  reports: {reporter: r.one.users({from: r.reports.reporter_id, to: r.users.id})},
  point_transactions: {user: r.one.users({from: r.point_transactions.user_id, to: r.users.id})},
  user_points: {user: r.one.users({from: r.user_points.user_id, to: r.users.id})},
  badges: {users: r.many.user_badges({from: r.badges.id, to: r.user_badges.badge_id})},
  user_badges: {
    user: r.one.users({from: r.user_badges.user_id, to: r.users.id}),
    badge: r.one.badges({from: r.user_badges.badge_id, to: r.badges.id}),
  },
  user_bans: {
    user: r.one.users({from: r.user_bans.user_id, to: r.users.id}),
    bannedByUser: r.one.users({from: r.user_bans.banned_by, to: r.users.id}),
  },
  announcements: {author: r.one.users({from: r.announcements.author_id, to: r.users.id})},
  moderation_logs: {actor: r.one.users({from: r.moderation_logs.actor_id, to: r.users.id})},
  audit_logs: {actor: r.one.users({from: r.audit_logs.actor_id, to: r.users.id})},
}))
