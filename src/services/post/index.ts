import {Effect, Layer, ServiceMap} from "effect"
import {and, desc, eq, inArray, lt, sql} from "drizzle-orm"
import {parse as uuidParse, v7} from "uuid"

import {Database, DatabaseError, schema} from "../database"
import {PostError} from "./errors"
import type {DraftInfo, PostDetail, PostInfo} from "./types"

export {PostError} from "./errors"
export type {DraftInfo, PostDetail, PostInfo} from "./types"

interface PostShape {
  readonly list: (opts: {
    sectionId?: string
    status?: schema.PostStatus
    cursor?: string
    limit?: number
  }) => Effect.Effect<{data: PostInfo[]; cursor: string | null}, DatabaseError>
  readonly get: (id: string) => Effect.Effect<PostDetail, PostError | DatabaseError>
  readonly create: (
    userId: string,
    data: {sectionId: string; title: string; content: string; tagIds?: string[]}
  ) => Effect.Effect<{id: string}, DatabaseError>
  readonly update: (
    userId: string,
    id: string,
    updates: {title?: string; content?: string; tagIds?: string[]},
    opts?: {bypassOwnership?: boolean}
  ) => Effect.Effect<void, PostError | DatabaseError>
  readonly remove: (
    userId: string,
    id: string,
    opts?: {bypassOwnership?: boolean}
  ) => Effect.Effect<void, PostError | DatabaseError>
  readonly pin: (id: string) => Effect.Effect<void, PostError | DatabaseError>
  readonly unpin: (id: string) => Effect.Effect<void, PostError | DatabaseError>
  readonly lock: (id: string) => Effect.Effect<void, PostError | DatabaseError>
  readonly unlock: (id: string) => Effect.Effect<void, PostError | DatabaseError>
  readonly incrementViewCount: (id: string) => Effect.Effect<void, DatabaseError>
  readonly saveDraft: (
    userId: string,
    data: {sectionId?: string; title?: string; content?: string}
  ) => Effect.Effect<{id: string}, PostError | DatabaseError>
  readonly listDrafts: (userId: string) => Effect.Effect<DraftInfo[], DatabaseError>
  readonly deleteDraft: (userId: string, id: string) => Effect.Effect<void, DatabaseError>
}

export class Post extends ServiceMap.Service<Post, PostShape>()("eforum/Post") {
  public static readonly layer = Layer.effect(
    Post,
    Effect.gen(function* () {
      const db = yield* Database

      const assertOwnership = (userId: string, postId: string) =>
        Effect.gen(function* () {
          const rows = yield* db(drizzle =>
            drizzle
              .select({id: schema.posts.id, userId: schema.posts.user_id})
              .from(schema.posts)
              .where(eq(schema.posts.id, postId))
              .limit(1)
          )
          if (rows.length === 0) {
            return yield* new PostError({reason: "not_found", message: "Post not found"})
          }
          if (rows[0].userId !== userId) {
            return yield* new PostError({reason: "forbidden", message: "Not the post owner"})
          }
        })

      const assertExists = (id: string) =>
        Effect.gen(function* () {
          const rows = yield* db(drizzle =>
            drizzle
              .select({id: schema.posts.id})
              .from(schema.posts)
              .where(eq(schema.posts.id, id))
              .limit(1)
          )
          if (rows.length === 0) {
            return yield* new PostError({reason: "not_found", message: "Post not found"})
          }
        })

      const infoFields = {
        id: schema.posts.id,
        userId: schema.posts.user_id,
        sectionId: schema.posts.section_id,
        title: schema.posts.title,
        status: schema.posts.status,
        isPinned: schema.posts.is_pinned,
        voteScore: schema.posts.vote_score,
        commentCount: schema.posts.comment_count,
        viewCount: schema.posts.view_count,
        createdAt: schema.posts.createdAt,
        updatedAt: schema.posts.updatedAt,
      }

      return Post.of({
        list: opts =>
          Effect.gen(function* () {
            const limit = opts.limit ?? 20
            const conditions = []
            if (opts.sectionId) conditions.push(eq(schema.posts.section_id, opts.sectionId))
            if (opts.status) {
              conditions.push(eq(schema.posts.status, opts.status))
            } else {
              conditions.push(inArray(schema.posts.status, ["active", "locked"]))
            }
            if (opts.cursor) conditions.push(lt(schema.posts.id, opts.cursor))

            const where = conditions.length > 0 ? and(...conditions) : undefined

            const rows = yield* db(drizzle =>
              drizzle
                .select({
                  ...infoFields,
                  authorName: sql<string>`coalesce(${schema.user_profiles.display_name}, ${schema.users.name})`,
                })
                .from(schema.posts)
                .innerJoin(schema.users, eq(schema.posts.user_id, schema.users.id))
                .leftJoin(
                  schema.user_profiles,
                  eq(schema.posts.user_id, schema.user_profiles.user_id)
                )
                .where(where)
                .orderBy(desc(schema.posts.createdAt))
                .limit(limit + 1)
            )

            const hasMore = rows.length > limit
            const data = hasMore ? rows.slice(0, limit) : rows
            const cursor = hasMore ? data[data.length - 1].id : null

            return {data, cursor}
          }),

        get: id =>
          Effect.gen(function* () {
            const rows = yield* db(drizzle =>
              drizzle
                .select({
                  ...infoFields,
                  content: schema.posts.content,
                  lastReplyAt: schema.posts.last_reply_at,
                  authorName: sql<string>`coalesce(${schema.user_profiles.display_name}, ${schema.users.name})`,
                  authorAvatarUrl: schema.user_profiles.avatar_url,
                  sectionName: schema.sections.name,
                })
                .from(schema.posts)
                .innerJoin(schema.users, eq(schema.posts.user_id, schema.users.id))
                .leftJoin(
                  schema.user_profiles,
                  eq(schema.posts.user_id, schema.user_profiles.user_id)
                )
                .innerJoin(schema.sections, eq(schema.posts.section_id, schema.sections.id))
                .where(eq(schema.posts.id, id))
                .limit(1)
            )
            if (rows.length === 0) {
              return yield* new PostError({reason: "not_found", message: "Post not found"})
            }
            const tagRows = yield* db(drizzle =>
              drizzle
                .select({id: schema.tags.id, name: schema.tags.name})
                .from(schema.link_post_tag)
                .innerJoin(schema.tags, eq(schema.link_post_tag.tag_id, schema.tags.id))
                .where(eq(schema.link_post_tag.post_id, id))
            )
            return {...rows[0], tags: tagRows}
          }),

        create: (userId, data) =>
          Effect.gen(function* () {
            const rows = yield* db(drizzle =>
              drizzle
                .insert(schema.posts)
                .values({
                  user_id: userId,
                  section_id: data.sectionId,
                  title: data.title,
                  content: data.content,
                })
                .returning({id: schema.posts.id})
            )
            const id = rows[0].id
            if (data.tagIds && data.tagIds.length > 0) {
              yield* db(drizzle =>
                drizzle
                  .insert(schema.link_post_tag)
                  .values(data.tagIds!.map(tag_id => ({post_id: id, tag_id})))
              )
            }
            return {id}
          }),

        update: (userId, id, updates, opts) =>
          Effect.gen(function* () {
            if (!opts?.bypassOwnership) yield* assertOwnership(userId, id)
            const set: Record<string, unknown> = {}
            if (updates.title !== undefined) set.title = updates.title
            if (updates.content !== undefined) set.content = updates.content
            if (Object.keys(set).length > 0) {
              yield* db(drizzle =>
                drizzle.update(schema.posts).set(set).where(eq(schema.posts.id, id))
              )
            }
            if (updates.tagIds !== undefined) {
              yield* db(drizzle =>
                drizzle.delete(schema.link_post_tag).where(eq(schema.link_post_tag.post_id, id))
              )
              if (updates.tagIds.length > 0) {
                yield* db(drizzle =>
                  drizzle
                    .insert(schema.link_post_tag)
                    .values(updates.tagIds!.map(tag_id => ({post_id: id, tag_id})))
                )
              }
            }
          }),

        remove: (userId, id, opts) =>
          Effect.gen(function* () {
            if (!opts?.bypassOwnership) yield* assertOwnership(userId, id)
            yield* db(drizzle => drizzle.delete(schema.posts).where(eq(schema.posts.id, id)))
          }),

        pin: id =>
          Effect.gen(function* () {
            yield* assertExists(id)
            yield* db(drizzle =>
              drizzle.update(schema.posts).set({is_pinned: true}).where(eq(schema.posts.id, id))
            )
          }),

        unpin: id =>
          Effect.gen(function* () {
            yield* assertExists(id)
            yield* db(drizzle =>
              drizzle.update(schema.posts).set({is_pinned: false}).where(eq(schema.posts.id, id))
            )
          }),

        lock: id =>
          Effect.gen(function* () {
            yield* assertExists(id)
            yield* db(drizzle =>
              drizzle.update(schema.posts).set({status: "locked"}).where(eq(schema.posts.id, id))
            )
          }),

        unlock: id =>
          Effect.gen(function* () {
            yield* assertExists(id)
            yield* db(drizzle =>
              drizzle.update(schema.posts).set({status: "active"}).where(eq(schema.posts.id, id))
            )
          }),

        incrementViewCount: id =>
          db(drizzle =>
            drizzle
              .update(schema.posts)
              .set({view_count: sql`${schema.posts.view_count} + 1`})
              .where(eq(schema.posts.id, id))
          ).pipe(Effect.asVoid),

        saveDraft: (userId, data) =>
          Effect.gen(function* () {
            const id = v7()
            const idBlob = uuidParse(id)
            const now = Date.now()
            const rows = yield* db(drizzle =>
              drizzle.all<{id: unknown}>(sql`
                INSERT INTO post_drafts (id, user_id, section_id, title, content, created_at, updated_at)
                SELECT ${idBlob}, ${userId}, ${data.sectionId ?? null}, ${data.title ?? null}, ${data.content ?? null}, ${now}, ${now}
                WHERE (SELECT count(*) FROM post_drafts WHERE user_id = ${userId}) < 20
                RETURNING id
              `)
            )
            if (rows.length === 0) {
              return yield* new PostError({reason: "limit_reached", message: "Draft limit reached"})
            }
            return {id}
          }),

        listDrafts: userId =>
          db(drizzle =>
            drizzle
              .select({
                id: schema.post_drafts.id,
                sectionId: schema.post_drafts.section_id,
                title: schema.post_drafts.title,
                content: schema.post_drafts.content,
                updatedAt: schema.post_drafts.updatedAt,
              })
              .from(schema.post_drafts)
              .where(eq(schema.post_drafts.user_id, userId))
          ),

        deleteDraft: (userId, id) =>
          db(drizzle =>
            drizzle
              .delete(schema.post_drafts)
              .where(and(eq(schema.post_drafts.id, id), eq(schema.post_drafts.user_id, userId)))
          ).pipe(Effect.asVoid),
      })
    })
  )
}
