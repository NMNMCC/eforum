import {Effect, Layer, ServiceMap} from "effect"
import {eq} from "drizzle-orm"

import {pickDefined} from "../_"
import {Database, DatabaseError, schema} from "../database"
import {SectionError} from "./errors"
import {buildTree} from "./helpers"
import type {SectionInfo, SectionTree} from "./types"

export {SectionError} from "./errors"
export type {SectionInfo, SectionTree} from "./types"

const mapSection = (r: {
  id: string
  parent_id: string | null
  name: string
  description: string | null
  sort_order: number
  rules: string | null
  post_count: number
}): SectionInfo => ({
  id: r.id,
  parentId: r.parent_id,
  name: r.name,
  description: r.description,
  sortOrder: r.sort_order,
  rules: r.rules,
  postCount: r.post_count,
})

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

      return Section.of({
        list: () =>
          db(d => d.query.sections.findMany()).pipe(Effect.map(rows => rows.map(mapSection))),

        tree: () =>
          db(d => d.query.sections.findMany()).pipe(
            Effect.map(rows => buildTree(rows.map(mapSection)))
          ),

        get: id =>
          Effect.gen(function* () {
            const row = yield* db(d => d.query.sections.findFirst({where: {id}}))
            if (!row)
              return yield* new SectionError({reason: "not_found", message: "Section not found"})
            return mapSection(row)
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
            const section = yield* db(d =>
              d.query.sections.findFirst({where: {id}, columns: {id: true}})
            )
            if (!section)
              return yield* new SectionError({reason: "not_found", message: "Section not found"})
            yield* db(d =>
              d
                .update(schema.sections)
                .set(
                  pickDefined({
                    name: updates.name,
                    description: updates.description,
                    sort_order: updates.sortOrder,
                    rules: updates.rules,
                  })
                )
                .where(eq(schema.sections.id, id))
            )
          }),

        remove: id =>
          Effect.gen(function* () {
            const section = yield* db(d =>
              d.query.sections.findFirst({where: {id}, columns: {id: true}})
            )
            if (!section)
              return yield* new SectionError({reason: "not_found", message: "Section not found"})
            yield* db(drizzle => drizzle.delete(schema.sections).where(eq(schema.sections.id, id)))
          }),
      })
    })
  )
}
