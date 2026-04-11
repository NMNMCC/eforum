import {Array, Effect, Layer, Option, ServiceMap} from "effect"
import {eq} from "drizzle-orm"

import {Database, DatabaseError, schema} from "../database"

interface TagShape {
  readonly list: () => Effect.Effect<
    Array<{id: string; name: string; postCount: number}>,
    DatabaseError
  >
  readonly getOrCreate: (name: string) => Effect.Effect<{id: string}, DatabaseError>
  readonly syncPostTags: (postId: string, tagIds: string[]) => Effect.Effect<void, DatabaseError>
  readonly forPost: (
    postId: string
  ) => Effect.Effect<Array<{id: string; name: string}>, DatabaseError>
}

export class Tag extends ServiceMap.Service<Tag, TagShape>()("eforum/Tag") {
  public static readonly layer = Layer.effect(
    Tag,
    Effect.gen(function* () {
      const db = yield* Database

      return Tag.of({
        list: () =>
          db(drizzle =>
            drizzle
              .select({
                id: schema.tags.id,
                name: schema.tags.name,
                postCount: schema.tags.post_count,
              })
              .from(schema.tags)
          ),

        getOrCreate: name =>
          Effect.gen(function* () {
            const existing = yield* db(drizzle =>
              drizzle
                .select({id: schema.tags.id})
                .from(schema.tags)
                .where(eq(schema.tags.name, name))
                .limit(1)
            )
            const found = Array.head(existing)
            if (Option.isSome(found)) {
              return {id: found.value.id}
            }
            const rows = yield* db(drizzle =>
              drizzle.insert(schema.tags).values({name}).returning({id: schema.tags.id})
            )
            return {id: Array.head(rows).pipe(Option.getOrThrow).id}
          }),

        syncPostTags: (postId, tagIds) =>
          Effect.gen(function* () {
            yield* db(drizzle =>
              drizzle.delete(schema.link_post_tag).where(eq(schema.link_post_tag.post_id, postId))
            )
            if (tagIds.length > 0) {
              yield* db(drizzle =>
                drizzle
                  .insert(schema.link_post_tag)
                  .values(tagIds.map(tag_id => ({post_id: postId, tag_id})))
              )
            }
          }),

        forPost: postId =>
          db(drizzle =>
            drizzle
              .select({id: schema.tags.id, name: schema.tags.name})
              .from(schema.link_post_tag)
              .innerJoin(schema.tags, eq(schema.link_post_tag.tag_id, schema.tags.id))
              .where(eq(schema.link_post_tag.post_id, postId))
          ),
      })
    })
  )
}
