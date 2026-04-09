import {Effect, Layer, ServiceMap} from "effect"
import {eq} from "drizzle-orm"

import {Database, DatabaseError, schema} from "../database"
import {SectionError} from "./errors"
import type {SectionInfo, SectionTree} from "./types"

export {SectionError} from "./errors"
export type {SectionInfo, SectionTree} from "./types"

interface SectionShape {
  readonly list: () => Effect.Effect<SectionInfo[], DatabaseError>
  readonly tree: () => Effect.Effect<SectionTree[], DatabaseError>
  readonly get: (id: string) => Effect.Effect<SectionInfo, SectionError | DatabaseError>
  readonly create: (data: {
    name: string
    description?: string
    parentId?: string
    sortOrder?: number
    rules?: string
  }) => Effect.Effect<{id: string}, DatabaseError>
  readonly update: (
    id: string,
    updates: {name?: string; description?: string; sortOrder?: number; rules?: string}
  ) => Effect.Effect<void, SectionError | DatabaseError>
  readonly remove: (id: string) => Effect.Effect<void, SectionError | DatabaseError>
}

export class Section extends ServiceMap.Service<Section, SectionShape>()("eforum/Section") {
  public static readonly layer = Layer.effect(
    Section,
    Effect.gen(function* () {
      const db = yield* Database

      const selectFields = {
        id: schema.sections.id,
        parentId: schema.sections.parent_id,
        name: schema.sections.name,
        description: schema.sections.description,
        sortOrder: schema.sections.sort_order,
        rules: schema.sections.rules,
        postCount: schema.sections.post_count,
      }

      const assertExists = (id: string) =>
        Effect.gen(function* () {
          const rows = yield* db(drizzle =>
            drizzle
              .select({id: schema.sections.id})
              .from(schema.sections)
              .where(eq(schema.sections.id, id))
              .limit(1)
          )
          if (rows.length === 0) {
            return yield* new SectionError({reason: "not_found", message: "Section not found"})
          }
        })

      const buildTree = (flat: SectionInfo[]): SectionTree[] => {
        const map = new Map<string, SectionTree>()
        const roots: SectionTree[] = []

        for (const s of flat) {
          map.set(s.id, {...s, children: []})
        }

        for (const node of map.values()) {
          if (node.parentId && map.has(node.parentId)) {
            map.get(node.parentId)!.children.push(node)
          } else {
            roots.push(node)
          }
        }

        return roots
      }

      return Section.of({
        list: () => db(drizzle => drizzle.select(selectFields).from(schema.sections)),

        tree: () =>
          db(drizzle => drizzle.select(selectFields).from(schema.sections)).pipe(
            Effect.map(buildTree)
          ),

        get: id =>
          Effect.gen(function* () {
            const rows = yield* db(drizzle =>
              drizzle
                .select(selectFields)
                .from(schema.sections)
                .where(eq(schema.sections.id, id))
                .limit(1)
            )
            if (rows.length === 0) {
              return yield* new SectionError({reason: "not_found", message: "Section not found"})
            }
            return rows[0]
          }),

        create: data =>
          Effect.gen(function* () {
            const rows = yield* db(drizzle =>
              drizzle
                .insert(schema.sections)
                .values({
                  name: data.name,
                  description: data.description,
                  parent_id: data.parentId,
                  sort_order: data.sortOrder ?? 0,
                  rules: data.rules,
                })
                .returning({id: schema.sections.id})
            )
            return {id: rows[0].id}
          }),

        update: (id, updates) =>
          Effect.gen(function* () {
            yield* assertExists(id)
            yield* db(drizzle =>
              drizzle
                .update(schema.sections)
                .set({
                  ...(updates.name !== undefined && {name: updates.name}),
                  ...(updates.description !== undefined && {description: updates.description}),
                  ...(updates.sortOrder !== undefined && {sort_order: updates.sortOrder}),
                  ...(updates.rules !== undefined && {rules: updates.rules}),
                })
                .where(eq(schema.sections.id, id))
            )
          }),

        remove: id =>
          Effect.gen(function* () {
            yield* assertExists(id)
            yield* db(drizzle => drizzle.delete(schema.sections).where(eq(schema.sections.id, id)))
          }),
      })
    })
  )
}
