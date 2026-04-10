import {Effect, Layer, ServiceMap} from "effect"
import {and, eq} from "drizzle-orm"

import {Database, DatabaseError, schema} from "../database"
import {AclError} from "./errors"
import {Acl} from "./index"

export {AclError} from "./errors"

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
            return {id: rows[0].id}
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
