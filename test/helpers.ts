import {Layer} from "effect"
import {SELF, env} from "cloudflare:test"
import {drizzle} from "drizzle-orm/d1"
import {v4} from "uuid"

import {Acl} from "../src/services/acl"
import {AclGroup} from "../src/services/acl/group"
import {ACL_ALLOW, type Permission} from "../src/services/acl/permissions"
import {AclRole} from "../src/services/acl/role"
import {Ban} from "../src/services/ban"
import {Cache} from "../src/services/cache"
import {Comment} from "../src/services/comment"
import {Database} from "../src/services/database"
import {relations} from "../src/services/database/relations"
import * as schema from "../src/services/database/schemas"
import {Guard} from "../src/services/guard"
import {Post} from "../src/services/post"
import {Profile} from "../src/services/profile"
import {Section} from "../src/services/section"
import {Vote} from "../src/services/vote"

// ── Drizzle instance for seeding ──

const db = drizzle((env as any).Database, {schema, relations})

// ── Seed helpers ──

export const seedUser = async (overrides?: Partial<{id: string; name: string; email: string}>) => {
  const id = overrides?.id ?? v4()
  const name = overrides?.name ?? `user-${id.slice(0, 8)}`
  const email = overrides?.email ?? `${id.slice(0, 8)}@test.local`
  await db.insert(schema.users).values({id, name, email})
  return {id, name, email}
}

export const seedSection = async (overrides?: Partial<{name: string; parentId: string}>) => {
  const rows = await db
    .insert(schema.sections)
    .values({
      name: overrides?.name ?? `section-${v4().slice(0, 8)}`,
      parent_id: overrides?.parentId,
    })
    .returning({id: schema.sections.id})
  return {id: rows[0].id}
}

export const seedPost = async (
  userId: string,
  sectionId: string,
  overrides?: Partial<{title: string; content: string; status: string}>
) => {
  const rows = await db
    .insert(schema.posts)
    .values({
      user_id: userId,
      section_id: sectionId,
      title: overrides?.title ?? "Test post",
      content: overrides?.content ?? "Test content",
      ...(overrides?.status && {status: overrides.status as any}),
    })
    .returning({id: schema.posts.id})
  return {id: rows[0].id}
}

export const seedProfile = async (
  userId: string,
  overrides?: Partial<{displayName: string; bio: string}>
) => {
  await db
    .insert(schema.user_profiles)
    .values({
      user_id: userId,
      display_name: overrides?.displayName ?? null,
      bio: overrides?.bio ?? null,
    })
}

export const seedSession = async (userId: string) => {
  const id = v4()
  const token = v4()
  const now = new Date()
  const expiresAt = new Date(Date.now() + 86400_000)
  await db
    .insert(schema.sessions)
    .values({id, token, userId, expiresAt, createdAt: now, updatedAt: now})
  return {id, token}
}

// ── ACL seed helpers ──

export const seedGroup = async (name: string, opts?: {isSystem?: boolean}) => {
  const rows = await db
    .insert(schema.acl_groups)
    .values({name, is_system: opts?.isSystem ?? false})
    .returning({id: schema.acl_groups.id})
  return {id: rows[0].id}
}

export const seedAclRole = async (
  name: string,
  roleType: "s_" | "m_" | "a_" | "u_",
  permissions: Permission[]
) => {
  const rows = await db
    .insert(schema.acl_roles)
    .values({name, role_type: roleType})
    .returning({id: schema.acl_roles.id})
  const roleId = rows[0].id
  if (permissions.length > 0) {
    await db
      .insert(schema.acl_role_permissions)
      .values(permissions.map(p => ({role_id: roleId, permission: p, setting: ACL_ALLOW})))
  }
  return {id: roleId}
}

export const seedGroupMember = async (groupId: string, userId: string) => {
  await db.insert(schema.acl_user_groups).values({user_id: userId, group_id: groupId})
}

export const seedAclEntry = async (opts: {
  subjectType: "user" | "group"
  subjectId: string
  roleId?: string
  permission?: string
  setting?: number
  sectionId?: string
}) => {
  const rows = await db
    .insert(schema.acl_entries)
    .values({
      subject_type: opts.subjectType,
      subject_id: opts.subjectId,
      role_id: opts.roleId ?? null,
      permission: opts.permission ?? null,
      setting: opts.setting ?? null,
      section_id: opts.sectionId ?? null,
    })
    .returning({id: schema.acl_entries.id})
  return {id: rows[0].id}
}

/**
 * Convenience: seed a user with admin ACL (a_board + all a_* via role).
 * Creates a role, an acl_entry, and returns the user.
 */
export const seedAdmin = async () => {
  const user = await seedUser()
  await seedAclEntry({
    subjectType: "user",
    subjectId: user.id,
    permission: "a_board",
    setting: ACL_ALLOW,
  })
  // Also grant m_edit, m_delete, m_pin, m_lock for moderation tests
  for (const perm of ["m_edit", "m_delete", "m_pin", "m_lock", "s_edit"] as Permission[]) {
    await seedAclEntry({
      subjectType: "user",
      subjectId: user.id,
      permission: perm,
      setting: ACL_ALLOW,
    })
  }
  return user
}

/**
 * Seed a section moderator: grants m_edit, m_delete, m_pin, m_lock scoped to section.
 */
export const seedModerator = async (userId: string, sectionId: string) => {
  for (const perm of [
    "m_edit",
    "m_delete",
    "m_pin",
    "m_lock",
    "m_report",
    "s_edit",
  ] as Permission[]) {
    await seedAclEntry({
      subjectType: "user",
      subjectId: userId,
      permission: perm,
      setting: ACL_ALLOW,
      sectionId,
    })
  }
}

// ── Pre-built test layers ──

export const SectionTestLayer = Section.layer.pipe(Layer.provide(Database.layer))
export const PostTestLayer = Post.layer.pipe(Layer.provide(Database.layer))
export const CommentTestLayer = Comment.layer.pipe(Layer.provide(Database.layer))
export const VoteTestLayer = Vote.layer.pipe(Layer.provide(Database.layer))
export const AclTestLayer = Acl.layer.pipe(
  Layer.provide(Cache.layer),
  Layer.provide(Database.layer)
)
export const AclRoleTestLayer = AclRole.layer.pipe(
  Layer.provide(Acl.layer),
  Layer.provide(Cache.layer),
  Layer.provide(Database.layer)
)
export const AclGroupTestLayer = AclGroup.layer.pipe(
  Layer.provide(Acl.layer),
  Layer.provide(Cache.layer),
  Layer.provide(Database.layer)
)
export const GuardTestLayer = Guard.layer.pipe(
  Layer.provide(Acl.layer),
  Layer.provide(Cache.layer),
  Layer.provide(Database.layer)
)
export const BanTestLayer = Ban.layer.pipe(Layer.provide(Database.layer))
export const ProfileTestLayer = Profile.layer.pipe(Layer.provide(Database.layer))

// ── API test helpers ──

export const signUp = async (name: string, email: string, password: string) => {
  const res = await SELF.fetch("http://localhost:8787/auth/sign-up/email", {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({name, email, password}),
  })
  if (!res.ok)
    return {token: null, cookie: null, userId: undefined as string | undefined, status: res.status}
  const body = (await res.json()) as any
  const token = body?.token as string | null
  // Capture set-cookie for session auth
  const setCookie = res.headers.get("set-cookie")
  const cookie = setCookie
    ? setCookie
        .split(",")
        .map(c => c.split(";")[0].trim())
        .join("; ")
    : null
  return {token, cookie, userId: body?.user?.id as string | undefined, status: res.status}
}

export const authFetch = (cookieOrToken: string, path: string, init?: RequestInit) => {
  const isCookie = cookieOrToken.includes("=")
  return SELF.fetch(`http://localhost:8787${path}`, {
    ...init,
    headers: {
      ...init?.headers,
      ...(isCookie ? {Cookie: cookieOrToken} : {Authorization: `Bearer ${cookieOrToken}`}),
      "Content-Type": "application/json",
    },
  })
}
