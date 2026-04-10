import {Duration, Effect, Layer, Option, ServiceMap} from "effect"
import {and, eq, inArray, isNull} from "drizzle-orm"

import {Cache} from "../cache"
import {Database, DatabaseError, schema} from "../database"
import {AclError} from "./errors"
import {
  ACL_ALLOW,
  ACL_NEVER,
  type AclSetting,
  PERMISSIONS,
  type Permission,
  isPermission,
} from "./permissions"

export {AclError} from "./errors"
export type {Permission} from "./permissions"

// ── Cache types ──

interface ResolvedAcl {
  global: Record<string, number>
  sections: Record<string, Record<string, number>>
}

const CACHE_TTL = Duration.minutes(5)
const cacheKey = (userId: string) => `acl:${userId}`

// ── Resolution algorithm ──

interface RawEntry {
  sectionId: string | null
  permission: string | null
  setting: number | null
  roleId: string | null
  priority: number // 1 = user, 2 = group
}

interface RolePermRow {
  permission: string
  setting: number
}

const resolve = (entries: RawEntry[], rolePermsMap: Map<string, RolePermRow[]>): ResolvedAcl => {
  const result: ResolvedAcl = {global: {}, sections: {}}

  // Expand entries: direct permissions + role permissions
  const expanded: {
    sectionId: string | null
    permission: string
    setting: number
    priority: number
  }[] = []

  for (const e of entries) {
    if (e.permission && e.setting != null) {
      // Direct permission
      expanded.push({
        sectionId: e.sectionId,
        permission: e.permission,
        setting: e.setting,
        priority: e.priority,
      })
    } else if (e.roleId) {
      // Role-based: expand all permissions from the role
      const rolePerms = rolePermsMap.get(e.roleId)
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

  // Group by (sectionKey, permission) → collect settings by priority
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
  const def = PERMISSIONS[permission]

  if (def.scope === "global" || !sectionId) {
    return (acl.global[permission] ?? 0) === ACL_ALLOW
  }

  // For local/both scoped permissions, combine global + local
  const globalVal = acl.global[permission] ?? 0
  const localVal = acl.sections[sectionId]?.[permission] ?? 0

  // NEVER at either level → denied
  if (globalVal === ACL_NEVER || localVal === ACL_NEVER) return false
  // ALLOW at either level → granted
  return globalVal === ACL_ALLOW || localVal === ACL_ALLOW
}

// ── Service ──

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

export class Acl extends ServiceMap.Service<Acl, AclShape>()("eforum/Acl") {
  public static readonly layer = Layer.effect(
    Acl,
    Effect.gen(function* () {
      const db = yield* Database
      const cache = yield* Cache

      // Load & cache resolved permissions for a user
      const loadAcl = (userId: string): Effect.Effect<ResolvedAcl, DatabaseError> =>
        Effect.gen(function* () {
          const cached = yield* cache.get<ResolvedAcl>(cacheKey(userId))
          if (Option.isSome(cached)) return cached.value

          // 1. Get user's group IDs
          const userGroups = yield* db(d =>
            d
              .select({group_id: schema.acl_user_groups.group_id})
              .from(schema.acl_user_groups)
              .where(eq(schema.acl_user_groups.user_id, userId))
          )
          const groupIds = userGroups.map(g => g.group_id)

          // 2. Get all ACL entries for user + groups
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

          // 3. Collect all referenced role IDs and load their permissions
          const allEntries: RawEntry[] = [
            ...userEntries.map(e => ({...e, priority: 1 as const})),
            ...groupEntries.map(e => ({...e, priority: 2 as const})),
          ]
          const roleIds = [...new Set(allEntries.map(e => e.roleId).filter(Boolean))] as string[]

          const rolePermsMap = new Map<string, RolePermRow[]>()
          if (roleIds.length > 0) {
            const rolePerms = yield* db(d =>
              d
                .select({
                  role_id: schema.acl_role_permissions.role_id,
                  permission: schema.acl_role_permissions.permission,
                  setting: schema.acl_role_permissions.setting,
                })
                .from(schema.acl_role_permissions)
                .where(inArray(schema.acl_role_permissions.role_id, roleIds))
            )
            for (const rp of rolePerms) {
              let arr = rolePermsMap.get(rp.role_id)
              if (!arr) {
                arr = []
                rolePermsMap.set(rp.role_id, arr)
              }
              arr.push({permission: rp.permission, setting: rp.setting})
            }
          }

          const acl = resolve(allEntries, rolePermsMap)
          yield* cache.set(cacheKey(userId), acl, CACHE_TTL)
          return acl
        })

      const invalidateUser = (userId: string) => cache.invalidate(cacheKey(userId))

      // Invalidate all users affected by a group change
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
              // If global allows, user has permission in all sections
              if ((acl.global[permission] ?? 0) === ACL_ALLOW) return result // empty = global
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

            // Upsert: delete existing then insert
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
            // Check role exists
            const role = yield* db(d =>
              d.query.acl_roles.findFirst({where: {id: roleId}, columns: {id: true}})
            )
            if (!role) return yield* new AclError({reason: "not_found", message: "Role not found"})

            // Check for duplicate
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
