import {Array, Duration, Effect, Layer, Option, Result, Schema, ServiceMap} from "effect"
import {and, eq, inArray, isNull} from "drizzle-orm"

import {Cache} from "../cache"
import {Database, DatabaseError, schema} from "../database"

// ── ServiceShape ──

interface AclShape {
  readonly check: (
    userId: string,
    permission: Permission,
    sectionId?: string
  ) => Effect.Effect<boolean, DatabaseError>

  readonly checkMany: (
    userId: string,
    permissions: readonly Permission[],
    sectionId?: string
  ) => Effect.Effect<ReadonlyMap<Permission, boolean>, DatabaseError>

  readonly require: (
    userId: string,
    permission: Permission,
    sectionId?: string
  ) => Effect.Effect<void, AclError | DatabaseError>

  readonly requireAny: (
    userId: string,
    permissions: readonly Permission[],
    sectionId?: string
  ) => Effect.Effect<void, AclError | DatabaseError>

  readonly getSectionsFor: (
    userId: string,
    permission: Permission
  ) => Effect.Effect<readonly string[], DatabaseError>

  readonly grant: (
    subjectType: "user" | "group",
    subjectId: string,
    permission: Permission,
    setting: AclSetting,
    sectionId?: string
  ) => Effect.Effect<void, AclError | DatabaseError>

  readonly revoke: (
    subjectType: "user" | "group",
    subjectId: string,
    permission: Permission,
    sectionId?: string
  ) => Effect.Effect<void, AclError | DatabaseError>

  readonly assignRole: (
    subjectType: "user" | "group",
    subjectId: string,
    roleId: string,
    sectionId?: string
  ) => Effect.Effect<void, AclError | DatabaseError>

  readonly revokeRole: (
    subjectType: "user" | "group",
    subjectId: string,
    roleId: string,
    sectionId?: string
  ) => Effect.Effect<void, AclError | DatabaseError>

  readonly invalidateUser: (userId: string) => Effect.Effect<void>
}

export interface AclGroupInfo {
  id: string
  name: string
  description: string | null
  isSystem: boolean
  sortOrder: number
}

interface AclGroupShape {
  readonly create: (data: {
    name: string
    description?: string
  }) => Effect.Effect<{id: string}, AclError | DatabaseError>
  readonly update: (
    groupId: string,
    data: {name?: string; description?: string}
  ) => Effect.Effect<void, AclError | DatabaseError>
  readonly remove: (groupId: string) => Effect.Effect<void, AclError | DatabaseError>
  readonly addUser: (
    groupId: string,
    userId: string
  ) => Effect.Effect<void, AclError | DatabaseError>
  readonly removeUser: (
    groupId: string,
    userId: string
  ) => Effect.Effect<void, AclError | DatabaseError>
  readonly list: () => Effect.Effect<readonly AclGroupInfo[], DatabaseError>
  readonly listMembers: (groupId: string) => Effect.Effect<readonly string[], DatabaseError>
  readonly listUserGroups: (userId: string) => Effect.Effect<readonly AclGroupInfo[], DatabaseError>
}

export interface AclRoleInfo {
  id: string
  name: string
  description: string | null
  roleType: string
  isSystem: boolean
  permissions: {permission: string; setting: number}[]
}

interface AclRoleShape {
  readonly create: (data: {
    name: string
    description?: string
    roleType: "s_" | "m_" | "a_" | "u_"
    permissions: readonly {permission: Permission; setting: AclSetting}[]
  }) => Effect.Effect<{id: string}, AclError | DatabaseError>
  readonly update: (
    roleId: string,
    data: {
      name?: string
      description?: string
      permissions?: readonly {permission: Permission; setting: AclSetting}[]
    }
  ) => Effect.Effect<void, AclError | DatabaseError>
  readonly remove: (roleId: string) => Effect.Effect<void, AclError | DatabaseError>
  readonly get: (roleId: string) => Effect.Effect<AclRoleInfo, AclError | DatabaseError>
  readonly list: (roleType?: string) => Effect.Effect<readonly AclRoleInfo[], DatabaseError>
}

// ── Service ──

export class Acl extends ServiceMap.Service<Acl, AclShape>()("eforum/Acl") {
  public static readonly layer = Layer.effect(
    Acl,
    Effect.gen(function* () {
      const db = yield* Database
      const cache = yield* Cache

      const loadAcl = (userId: string): Effect.Effect<ResolvedAcl, DatabaseError> =>
        Effect.gen(function* () {
          const cached = yield* cache.get<ResolvedAcl>(cacheKey(userId))
          if (Option.isSome(cached)) return cached.value

          const userGroups = yield* db(d =>
            d
              .select({group_id: schema.acl_user_groups.group_id})
              .from(schema.acl_user_groups)
              .where(eq(schema.acl_user_groups.user_id, userId))
          )
          const groupIds = userGroups.map(g => g.group_id)

          const userEntries = yield* db(d =>
            d
              .select({
                sectionId: schema.acl_entries.section_id,
                permission: schema.acl_entries.permission,
                setting: schema.acl_entries.setting,
                roleId: schema.acl_entries.role_id,
              })
              .from(schema.acl_entries)
              .where(
                and(
                  eq(schema.acl_entries.subject_type, "user"),
                  eq(schema.acl_entries.subject_id, userId)
                )
              )
          )

          const groupEntries =
            groupIds.length > 0
              ? yield* db(d =>
                  d
                    .select({
                      sectionId: schema.acl_entries.section_id,
                      permission: schema.acl_entries.permission,
                      setting: schema.acl_entries.setting,
                      roleId: schema.acl_entries.role_id,
                    })
                    .from(schema.acl_entries)
                    .where(
                      and(
                        eq(schema.acl_entries.subject_type, "group"),
                        inArray(schema.acl_entries.subject_id, groupIds)
                      )
                    )
                )
              : []

          const allEntries: RawEntry[] = [
            ...userEntries.map(e => ({...e, priority: 1 as const})),
            ...groupEntries.map(e => ({...e, priority: 2 as const})),
          ]
          const roleIds = Array.dedupe(
            Array.filterMap(allEntries, e =>
              e.roleId ? Result.succeed(e.roleId) : Result.failVoid
            )
          )

          const rolePermsMap: Record<string, ReadonlyArray<RolePermRow>> =
            roleIds.length > 0
              ? Array.groupBy(
                  yield* db(d =>
                    d
                      .select({
                        role_id: schema.acl_role_permissions.role_id,
                        permission: schema.acl_role_permissions.permission,
                        setting: schema.acl_role_permissions.setting,
                      })
                      .from(schema.acl_role_permissions)
                      .where(inArray(schema.acl_role_permissions.role_id, roleIds))
                  ),
                  rp => rp.role_id
                )
              : {}

          const acl = resolve(allEntries, rolePermsMap)
          yield* cache.set(cacheKey(userId), acl, CACHE_TTL)
          return acl
        })

      const invalidateUser = (userId: string) => cache.invalidate(cacheKey(userId))

      const invalidateGroup = (groupId: string): Effect.Effect<void, DatabaseError> =>
        Effect.gen(function* () {
          const members = yield* db(d =>
            d
              .select({user_id: schema.acl_user_groups.user_id})
              .from(schema.acl_user_groups)
              .where(eq(schema.acl_user_groups.group_id, groupId))
          )
          yield* Effect.forEach(members, m => invalidateUser(m.user_id), {discard: true})
        })

      return Acl.of({
        check: (userId, permission, sectionId) =>
          loadAcl(userId).pipe(Effect.map(acl => checkResolved(acl, permission, sectionId))),

        checkMany: (userId, permissions, sectionId) =>
          loadAcl(userId).pipe(
            Effect.map(acl => {
              const map = new Map<Permission, boolean>()
              for (const p of permissions) map.set(p, checkResolved(acl, p, sectionId))
              return map
            })
          ),

        require: (userId, permission, sectionId) =>
          Effect.gen(function* () {
            const allowed = yield* loadAcl(userId).pipe(
              Effect.map(acl => checkResolved(acl, permission, sectionId))
            )
            if (!allowed)
              return yield* new AclError({
                reason: "forbidden",
                message: `Missing permission: ${permission}`,
              })
          }),

        requireAny: (userId, permissions, sectionId) =>
          Effect.gen(function* () {
            const acl = yield* loadAcl(userId)
            const any = permissions.some(p => checkResolved(acl, p, sectionId))
            if (!any)
              return yield* new AclError({
                reason: "forbidden",
                message: `Missing all permissions: ${permissions.join(", ")}`,
              })
          }),

        getSectionsFor: (userId, permission) =>
          loadAcl(userId).pipe(
            Effect.map(acl => {
              const result: string[] = []
              if ((acl.global[permission] ?? 0) === ACL_ALLOW) return result
              for (const [sId, perms] of Object.entries(acl.sections)) {
                if ((perms[permission] ?? 0) === ACL_ALLOW) result.push(sId)
              }
              return result
            })
          ),

        grant: (subjectType, subjectId, permission, setting, sectionId) =>
          Effect.gen(function* () {
            if (!isPermission(permission))
              return yield* new AclError({
                reason: "invalid_permission",
                message: `Unknown permission: ${permission}`,
              })

            yield* db(d =>
              d
                .delete(schema.acl_entries)
                .where(
                  and(
                    eq(schema.acl_entries.subject_type, subjectType),
                    eq(schema.acl_entries.subject_id, subjectId),
                    eq(schema.acl_entries.permission, permission),
                    sectionId
                      ? eq(schema.acl_entries.section_id, sectionId)
                      : isNull(schema.acl_entries.section_id)
                  )
                )
            )
            yield* db(d =>
              d
                .insert(schema.acl_entries)
                .values({
                  subject_type: subjectType,
                  subject_id: subjectId,
                  permission,
                  setting,
                  section_id: sectionId ?? null,
                })
            )

            if (subjectType === "user") yield* invalidateUser(subjectId)
            else yield* invalidateGroup(subjectId)
          }),

        revoke: (subjectType, subjectId, permission, sectionId) =>
          Effect.gen(function* () {
            yield* db(d =>
              d
                .delete(schema.acl_entries)
                .where(
                  and(
                    eq(schema.acl_entries.subject_type, subjectType),
                    eq(schema.acl_entries.subject_id, subjectId),
                    eq(schema.acl_entries.permission, permission),
                    sectionId
                      ? eq(schema.acl_entries.section_id, sectionId)
                      : isNull(schema.acl_entries.section_id)
                  )
                )
            )
            if (subjectType === "user") yield* invalidateUser(subjectId)
            else yield* invalidateGroup(subjectId)
          }),

        assignRole: (subjectType, subjectId, roleId, sectionId) =>
          Effect.gen(function* () {
            const role = yield* db(d =>
              d.query.acl_roles.findFirst({where: {id: roleId}, columns: {id: true}})
            )
            if (!role) return yield* new AclError({reason: "not_found", message: "Role not found"})

            const existing = yield* db(d =>
              d
                .select({id: schema.acl_entries.id})
                .from(schema.acl_entries)
                .where(
                  and(
                    eq(schema.acl_entries.subject_type, subjectType),
                    eq(schema.acl_entries.subject_id, subjectId),
                    eq(schema.acl_entries.role_id, roleId),
                    sectionId
                      ? eq(schema.acl_entries.section_id, sectionId)
                      : isNull(schema.acl_entries.section_id)
                  )
                )
                .limit(1)
            )
            if (existing.length > 0)
              return yield* new AclError({reason: "duplicate", message: "Role already assigned"})

            yield* db(d =>
              d
                .insert(schema.acl_entries)
                .values({
                  subject_type: subjectType,
                  subject_id: subjectId,
                  role_id: roleId,
                  section_id: sectionId ?? null,
                })
            )

            if (subjectType === "user") yield* invalidateUser(subjectId)
            else yield* invalidateGroup(subjectId)
          }),

        revokeRole: (subjectType, subjectId, roleId, sectionId) =>
          Effect.gen(function* () {
            yield* db(d =>
              d
                .delete(schema.acl_entries)
                .where(
                  and(
                    eq(schema.acl_entries.subject_type, subjectType),
                    eq(schema.acl_entries.subject_id, subjectId),
                    eq(schema.acl_entries.role_id, roleId),
                    sectionId
                      ? eq(schema.acl_entries.section_id, sectionId)
                      : isNull(schema.acl_entries.section_id)
                  )
                )
            )
            if (subjectType === "user") yield* invalidateUser(subjectId)
            else yield* invalidateGroup(subjectId)
          }),

        invalidateUser,
      })
    })
  )
}

export class AclGroup extends ServiceMap.Service<AclGroup, AclGroupShape>()("eforum/AclGroup") {
  public static readonly layer = Layer.effect(
    AclGroup,
    Effect.gen(function* () {
      const db = yield* Database
      const acl = yield* Acl

      return AclGroup.of({
        create: data =>
          Effect.gen(function* () {
            const rows = yield* db(d =>
              d
                .insert(schema.acl_groups)
                .values({name: data.name, description: data.description ?? null})
                .returning({id: schema.acl_groups.id})
            )
            return {id: Array.head(rows).pipe(Option.getOrThrow).id}
          }),

        update: (groupId, data) =>
          Effect.gen(function* () {
            const existing = yield* db(d =>
              d.query.acl_groups.findFirst({
                where: {id: groupId},
                columns: {id: true, is_system: true},
              })
            )
            if (!existing)
              return yield* new AclError({reason: "not_found", message: "Group not found"})

            yield* db(d =>
              d
                .update(schema.acl_groups)
                .set({
                  ...(data.name && {name: data.name}),
                  ...(data.description !== undefined && {description: data.description}),
                })
                .where(eq(schema.acl_groups.id, groupId))
            )
          }),

        remove: groupId =>
          Effect.gen(function* () {
            const existing = yield* db(d =>
              d.query.acl_groups.findFirst({
                where: {id: groupId},
                columns: {id: true, is_system: true},
              })
            )
            if (!existing)
              return yield* new AclError({reason: "not_found", message: "Group not found"})
            if (existing.is_system)
              return yield* new AclError({
                reason: "system_protected",
                message: "Cannot delete system group",
              })
            yield* db(d => d.delete(schema.acl_groups).where(eq(schema.acl_groups.id, groupId)))
          }),

        addUser: (groupId, userId) =>
          Effect.gen(function* () {
            yield* db(d =>
              d
                .insert(schema.acl_user_groups)
                .values({user_id: userId, group_id: groupId})
                .onConflictDoNothing()
            )
            yield* acl.invalidateUser(userId)
          }),

        removeUser: (groupId, userId) =>
          Effect.gen(function* () {
            yield* db(d =>
              d
                .delete(schema.acl_user_groups)
                .where(
                  and(
                    eq(schema.acl_user_groups.user_id, userId),
                    eq(schema.acl_user_groups.group_id, groupId)
                  )
                )
            )
            yield* acl.invalidateUser(userId)
          }),

        list: () =>
          db(d => d.query.acl_groups.findMany({orderBy: {sort_order: "asc"}})).pipe(
            Effect.map(rows =>
              rows.map(g => ({
                id: g.id,
                name: g.name,
                description: g.description,
                isSystem: g.is_system,
                sortOrder: g.sort_order,
              }))
            )
          ),

        listMembers: groupId =>
          db(d =>
            d
              .select({user_id: schema.acl_user_groups.user_id})
              .from(schema.acl_user_groups)
              .where(eq(schema.acl_user_groups.group_id, groupId))
          ).pipe(Effect.map(rows => rows.map(r => r.user_id))),

        listUserGroups: userId =>
          db(d =>
            d.query.acl_user_groups.findMany({where: {user_id: userId}, with: {group: true}})
          ).pipe(
            Effect.map(rows =>
              rows
                .filter(r => r.group)
                .map(r => ({
                  id: r.group.id,
                  name: r.group.name,
                  description: r.group.description,
                  isSystem: r.group.is_system,
                  sortOrder: r.group.sort_order,
                }))
            )
          ),
      })
    })
  )
}

export class AclRole extends ServiceMap.Service<AclRole, AclRoleShape>()("eforum/AclRole") {
  public static readonly layer = Layer.effect(
    AclRole,
    Effect.gen(function* () {
      const db = yield* Database
      const acl = yield* Acl

      const loadRole = (roleId: string): Effect.Effect<AclRoleInfo, AclError | DatabaseError> =>
        Effect.gen(function* () {
          const role = yield* db(d =>
            d.query.acl_roles.findFirst({where: {id: roleId}, with: {permissions: true}})
          )
          if (!role) return yield* new AclError({reason: "not_found", message: "Role not found"})
          return {
            id: role.id,
            name: role.name,
            description: role.description,
            roleType: role.role_type,
            isSystem: role.is_system,
            permissions: (role.permissions ?? []).map(p => ({
              permission: p.permission,
              setting: p.setting,
            })),
          }
        })

      return AclRole.of({
        create: data =>
          Effect.gen(function* () {
            for (const p of data.permissions) {
              if (!isPermission(p.permission))
                return yield* new AclError({
                  reason: "invalid_permission",
                  message: `Unknown permission: ${p.permission}`,
                })
            }
            const rows = yield* db(d =>
              d
                .insert(schema.acl_roles)
                .values({
                  name: data.name,
                  description: data.description ?? null,
                  role_type: data.roleType,
                })
                .returning({id: schema.acl_roles.id})
            )
            const roleId = Array.head(rows).pipe(Option.getOrThrow).id

            if (data.permissions.length > 0) {
              yield* db(d =>
                d
                  .insert(schema.acl_role_permissions)
                  .values(
                    data.permissions.map(p => ({
                      role_id: roleId,
                      permission: p.permission,
                      setting: p.setting,
                    }))
                  )
              )
            }

            return {id: roleId}
          }),

        update: (roleId, data) =>
          Effect.gen(function* () {
            const existing = yield* db(d =>
              d.query.acl_roles.findFirst({
                where: {id: roleId},
                columns: {id: true, is_system: true},
              })
            )
            if (!existing)
              return yield* new AclError({reason: "not_found", message: "Role not found"})

            if (data.name || data.description !== undefined) {
              yield* db(d =>
                d
                  .update(schema.acl_roles)
                  .set({
                    ...(data.name && {name: data.name}),
                    ...(data.description !== undefined && {description: data.description}),
                  })
                  .where(eq(schema.acl_roles.id, roleId))
              )
            }

            if (data.permissions) {
              for (const p of data.permissions) {
                if (!isPermission(p.permission))
                  return yield* new AclError({
                    reason: "invalid_permission",
                    message: `Unknown permission: ${p.permission}`,
                  })
              }

              yield* db(d =>
                d
                  .delete(schema.acl_role_permissions)
                  .where(eq(schema.acl_role_permissions.role_id, roleId))
              )
              if (data.permissions.length > 0) {
                yield* db(d =>
                  d
                    .insert(schema.acl_role_permissions)
                    .values(
                      data.permissions.map(p => ({
                        role_id: roleId,
                        permission: p.permission,
                        setting: p.setting,
                      }))
                    )
                )
              }

              const entries = yield* db(d =>
                d
                  .select({
                    subject_type: schema.acl_entries.subject_type,
                    subject_id: schema.acl_entries.subject_id,
                  })
                  .from(schema.acl_entries)
                  .where(eq(schema.acl_entries.role_id, roleId))
              )
              for (const e of entries) {
                if (e.subject_type === "user") yield* acl.invalidateUser(e.subject_id)
              }
            }
          }),

        remove: roleId =>
          Effect.gen(function* () {
            const existing = yield* db(d =>
              d.query.acl_roles.findFirst({
                where: {id: roleId},
                columns: {id: true, is_system: true},
              })
            )
            if (!existing)
              return yield* new AclError({reason: "not_found", message: "Role not found"})
            if (existing.is_system)
              return yield* new AclError({
                reason: "system_protected",
                message: "Cannot delete system role",
              })

            yield* db(d => d.delete(schema.acl_roles).where(eq(schema.acl_roles.id, roleId)))
          }),

        get: loadRole,

        list: roleType =>
          Effect.gen(function* () {
            const roles = yield* db(d =>
              d.query.acl_roles.findMany({
                ...(roleType && {where: {role_type: roleType}}),
                with: {permissions: true},
                orderBy: {sort_order: "asc"},
              })
            )
            return roles.map(r => ({
              id: r.id,
              name: r.name,
              description: r.description,
              roleType: r.role_type,
              isSystem: r.is_system,
              permissions: (r.permissions ?? []).map(p => ({
                permission: p.permission,
                setting: p.setting,
              })),
            }))
          }),
      })
    })
  )
}

// ── Helpers ──

// Permissions

export type PermissionScope = "global" | "local" | "both"

export interface PermissionDef {
  readonly key: string
  readonly scope: PermissionScope
}

const def = <K extends string>(
  key: K,
  scope: PermissionScope
): PermissionDef & {readonly key: K} => ({key, scope})

export const S_READ = def("s_read", "local")
export const S_POST = def("s_post", "local")
export const S_REPLY = def("s_reply", "local")
export const S_EDIT = def("s_edit", "local")
export const S_DELETE = def("s_delete", "local")
export const S_VOTE = def("s_vote", "local")
export const S_REPORT = def("s_report", "local")
export const S_ATTACH = def("s_attach", "local")
export const S_SEARCH = def("s_search", "local")

export const M_EDIT = def("m_edit", "both")
export const M_DELETE = def("m_delete", "both")
export const M_LOCK = def("m_lock", "both")
export const M_PIN = def("m_pin", "both")
export const M_MOVE = def("m_move", "both")
export const M_REPORT = def("m_report", "both")
export const M_BAN = def("m_ban", "global")
export const M_WARN = def("m_warn", "global")

export const A_BOARD = def("a_board", "global")
export const A_SECTION = def("a_section", "global")
export const A_USER = def("a_user", "global")
export const A_BAN = def("a_ban", "global")
export const A_ROLE = def("a_role", "global")
export const A_GROUP = def("a_group", "global")
export const A_ANNOUNCE = def("a_announce", "global")
export const A_WORDS = def("a_words", "global")
export const A_AUDIT = def("a_audit", "global")

export const U_PROFILE = def("u_profile", "global")
export const U_AVATAR = def("u_avatar", "global")
export const U_SIG = def("u_sig", "global")
export const U_SEARCH = def("u_search", "global")

export const PERMISSIONS = {
  s_read: S_READ,
  s_post: S_POST,
  s_reply: S_REPLY,
  s_edit: S_EDIT,
  s_delete: S_DELETE,
  s_vote: S_VOTE,
  s_report: S_REPORT,
  s_attach: S_ATTACH,
  s_search: S_SEARCH,
  m_edit: M_EDIT,
  m_delete: M_DELETE,
  m_lock: M_LOCK,
  m_pin: M_PIN,
  m_move: M_MOVE,
  m_report: M_REPORT,
  m_ban: M_BAN,
  m_warn: M_WARN,
  a_board: A_BOARD,
  a_section: A_SECTION,
  a_user: A_USER,
  a_ban: A_BAN,
  a_role: A_ROLE,
  a_group: A_GROUP,
  a_announce: A_ANNOUNCE,
  a_words: A_WORDS,
  a_audit: A_AUDIT,
  u_profile: U_PROFILE,
  u_avatar: U_AVATAR,
  u_sig: U_SIG,
  u_search: U_SEARCH,
} as const

export type Permission = keyof typeof PERMISSIONS

export const PERMISSION_KEYS = Object.keys(PERMISSIONS) as Permission[]

export const isPermission = (value: string): value is Permission => value in PERMISSIONS

export const ACL_ALLOW = 1 as const
export const ACL_DENY = 0 as const
export const ACL_NEVER = -1 as const

export type AclSetting = typeof ACL_ALLOW | typeof ACL_NEVER

export const DEFAULT_ROLES = {
  ROLE_USER_STANDARD: {
    type: "u_" as const,
    description: "Standard user permissions",
    permissions: ["u_profile", "u_avatar", "u_sig", "u_search"] as Permission[],
  },
  ROLE_SECTION_STANDARD: {
    type: "s_" as const,
    description: "Standard section permissions",
    permissions: [
      "s_read",
      "s_post",
      "s_reply",
      "s_edit",
      "s_delete",
      "s_vote",
      "s_report",
      "s_search",
    ] as Permission[],
  },
  ROLE_SECTION_READONLY: {
    type: "s_" as const,
    description: "Read-only section permissions",
    permissions: ["s_read", "s_search"] as Permission[],
  },
  ROLE_MOD_STANDARD: {
    type: "m_" as const,
    description: "Standard moderator permissions",
    permissions: ["m_edit", "m_delete", "m_lock", "m_pin", "m_report"] as Permission[],
  },
  ROLE_MOD_FULL: {
    type: "m_" as const,
    description: "Full moderator permissions",
    permissions: [
      "m_edit",
      "m_delete",
      "m_lock",
      "m_pin",
      "m_move",
      "m_report",
      "m_ban",
      "m_warn",
    ] as Permission[],
  },
  ROLE_ADMIN_STANDARD: {
    type: "a_" as const,
    description: "Standard admin permissions",
    permissions: [
      "a_board",
      "a_section",
      "a_user",
      "a_ban",
      "a_announce",
      "a_words",
      "a_audit",
    ] as Permission[],
  },
  ROLE_ADMIN_FULL: {
    type: "a_" as const,
    description: "Full admin permissions",
    permissions: [
      "a_board",
      "a_section",
      "a_user",
      "a_ban",
      "a_role",
      "a_group",
      "a_announce",
      "a_words",
      "a_audit",
    ] as Permission[],
  },
} as const

// ACL resolution

interface ResolvedAcl {
  global: Record<string, number>
  sections: Record<string, Record<string, number>>
}

const CACHE_TTL = Duration.minutes(5)
const cacheKey = (userId: string) => `acl:${userId}`

interface RawEntry {
  sectionId: string | null
  permission: string | null
  setting: number | null
  roleId: string | null
  priority: number
}

interface RolePermRow {
  permission: string
  setting: number
}

const resolve = (
  entries: RawEntry[],
  rolePermsMap: Record<string, ReadonlyArray<RolePermRow>>
): ResolvedAcl => {
  const result: ResolvedAcl = {global: {}, sections: {}}

  const expanded: {
    sectionId: string | null
    permission: string
    setting: number
    priority: number
  }[] = []

  for (const e of entries) {
    if (e.permission && e.setting != null) {
      expanded.push({
        sectionId: e.sectionId,
        permission: e.permission,
        setting: e.setting,
        priority: e.priority,
      })
    } else if (e.roleId) {
      const rolePerms = rolePermsMap[e.roleId]
      if (rolePerms) {
        for (const rp of rolePerms) {
          expanded.push({
            sectionId: e.sectionId,
            permission: rp.permission,
            setting: rp.setting,
            priority: e.priority,
          })
        }
      }
    }
  }

  const map = new Map<string, {user: number[]; group: number[]}>()

  for (const row of expanded) {
    const sKey = row.sectionId ?? "_global"
    const mKey = `${sKey}:${row.permission}`
    let entry = map.get(mKey)
    if (!entry) {
      entry = {user: [], group: []}
      map.set(mKey, entry)
    }
    if (row.priority === 1) entry.user.push(row.setting)
    else entry.group.push(row.setting)
  }

  for (const [mKey, entry] of map) {
    const [sKey, perm] = mKey.split(":", 2)
    let resolved: number

    if (entry.user.length > 0) {
      resolved = entry.user.includes(ACL_NEVER) ? ACL_NEVER : ACL_ALLOW
    } else if (entry.group.length > 0) {
      resolved = entry.group.includes(ACL_NEVER) ? ACL_NEVER : ACL_ALLOW
    } else {
      continue
    }

    if (sKey === "_global") {
      result.global[perm] = resolved
    } else {
      if (!result.sections[sKey]) result.sections[sKey] = {}
      result.sections[sKey][perm] = resolved
    }
  }

  return result
}

const checkResolved = (acl: ResolvedAcl, permission: Permission, sectionId?: string): boolean => {
  const d = PERMISSIONS[permission]

  if (d.scope === "global" || !sectionId) {
    return (acl.global[permission] ?? 0) === ACL_ALLOW
  }

  const globalVal = acl.global[permission] ?? 0
  const localVal = acl.sections[sectionId]?.[permission] ?? 0

  if (globalVal === ACL_NEVER || localVal === ACL_NEVER) return false
  return globalVal === ACL_ALLOW || localVal === ACL_ALLOW
}

// ── Errors ──

export class AclError extends Schema.TaggedErrorClass<AclError>()("AclError", {
  reason: Schema.Literals([
    "forbidden",
    "not_found",
    "duplicate",
    "invalid_permission",
    "system_protected",
  ]),
  message: Schema.String,
}) {}
