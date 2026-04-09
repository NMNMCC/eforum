import {Effect, Layer, ServiceMap} from "effect"
import {type SQL, and, eq, isNull} from "drizzle-orm"

import type {Role as RoleType} from "../../enums"
import {Database, DatabaseError, schema} from "../database"
import {RoleError} from "./errors"
import type {UserRole} from "./types"

export {RoleError} from "./errors"
export type {UserRole} from "./types"

interface RoleShape {
  readonly assign: (
    userId: string,
    role: RoleType,
    sectionId?: string
  ) => Effect.Effect<{id: string}, RoleError | DatabaseError>
  readonly revoke: (
    userId: string,
    role: RoleType,
    sectionId?: string
  ) => Effect.Effect<void, RoleError | DatabaseError>
  readonly check: (
    userId: string,
    role: RoleType,
    sectionId?: string
  ) => Effect.Effect<boolean, DatabaseError>
  readonly listForUser: (userId: string) => Effect.Effect<UserRole[], DatabaseError>
  readonly listModerators: (sectionId: string) => Effect.Effect<UserRole[], DatabaseError>
  readonly isAdminOrMod: (
    userId: string,
    sectionId?: string
  ) => Effect.Effect<boolean, DatabaseError>
}

export class Role extends ServiceMap.Service<Role, RoleShape>()("eforum/Role") {
  public static readonly layer = Layer.effect(
    Role,
    Effect.gen(function* () {
      const db = yield* Database

      const sectionFilter = (sectionId?: string): SQL =>
        sectionId
          ? eq(schema.user_roles.section_id, sectionId)
          : isNull(schema.user_roles.section_id)

      return Role.of({
        assign: (userId, role, sectionId) =>
          Effect.gen(function* () {
            const existing = yield* db(drizzle =>
              drizzle
                .select({id: schema.user_roles.id})
                .from(schema.user_roles)
                .where(
                  and(
                    eq(schema.user_roles.user_id, userId),
                    eq(schema.user_roles.role, role),
                    sectionFilter(sectionId)
                  )
                )
                .limit(1)
            )
            if (existing.length > 0) {
              return yield* new RoleError({reason: "duplicate", message: "Role already assigned"})
            }
            const rows = yield* db(drizzle =>
              drizzle
                .insert(schema.user_roles)
                .values({user_id: userId, role, section_id: sectionId ?? null})
                .returning({id: schema.user_roles.id})
            )
            return {id: rows[0].id}
          }),

        revoke: (userId, role, sectionId) =>
          Effect.gen(function* () {
            const existing = yield* db(drizzle =>
              drizzle
                .select({id: schema.user_roles.id})
                .from(schema.user_roles)
                .where(
                  and(
                    eq(schema.user_roles.user_id, userId),
                    eq(schema.user_roles.role, role),
                    sectionFilter(sectionId)
                  )
                )
                .limit(1)
            )
            if (existing.length === 0) {
              return yield* new RoleError({
                reason: "not_found",
                message: "Role assignment not found",
              })
            }
            yield* db(drizzle =>
              drizzle.delete(schema.user_roles).where(eq(schema.user_roles.id, existing[0].id))
            )
          }),

        check: (userId, role, sectionId) =>
          db(drizzle =>
            drizzle
              .select({id: schema.user_roles.id})
              .from(schema.user_roles)
              .where(
                and(
                  eq(schema.user_roles.user_id, userId),
                  eq(schema.user_roles.role, role),
                  sectionFilter(sectionId)
                )
              )
              .limit(1)
          ).pipe(Effect.map(rows => rows.length > 0)),

        listForUser: userId =>
          db(drizzle =>
            drizzle
              .select({
                id: schema.user_roles.id,
                userId: schema.user_roles.user_id,
                role: schema.user_roles.role,
                sectionId: schema.user_roles.section_id,
              })
              .from(schema.user_roles)
              .where(eq(schema.user_roles.user_id, userId))
          ),

        listModerators: sectionId =>
          db(drizzle =>
            drizzle
              .select({
                id: schema.user_roles.id,
                userId: schema.user_roles.user_id,
                role: schema.user_roles.role,
                sectionId: schema.user_roles.section_id,
              })
              .from(schema.user_roles)
              .where(
                and(
                  eq(schema.user_roles.role, "moderator"),
                  eq(schema.user_roles.section_id, sectionId)
                )
              )
          ),

        isAdminOrMod: (userId, sectionId) =>
          Effect.gen(function* () {
            const rows = yield* db(drizzle =>
              drizzle
                .select({id: schema.user_roles.id})
                .from(schema.user_roles)
                .where(
                  and(eq(schema.user_roles.user_id, userId), eq(schema.user_roles.role, "admin"))
                )
                .limit(1)
            )
            if (rows.length > 0) return true
            if (!sectionId) return false
            const modRows = yield* db(drizzle =>
              drizzle
                .select({id: schema.user_roles.id})
                .from(schema.user_roles)
                .where(
                  and(
                    eq(schema.user_roles.user_id, userId),
                    eq(schema.user_roles.role, "moderator"),
                    eq(schema.user_roles.section_id, sectionId)
                  )
                )
                .limit(1)
            )
            return modRows.length > 0
          }),
      })
    })
  )
}
