import {Effect, Layer, ServiceMap} from "effect"
import {and, eq} from "drizzle-orm"

import {Database, DatabaseError, schema} from "../database"
import {AclError} from "./errors"
import {Acl} from "./index"
import {ACL_ALLOW, type AclSetting, type Permission, isPermission} from "./permissions"

export {AclError} from "./errors"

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
            const roleId = rows[0].id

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

              // Replace all permissions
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

              // Invalidate all subjects assigned this role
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

            // Cascade handles acl_role_permissions + acl_entries cleanup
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
