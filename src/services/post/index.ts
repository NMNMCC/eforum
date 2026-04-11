import {Array, Data, Effect, Layer, Option, Schema, ServiceMap} from "effect"
import {and, eq, sql} from "drizzle-orm"
import {parse as uuidParse, v7} from "uuid"

import type {PostStatus} from "../../enums"
import {pickDefined} from "../_"
import {Database, DatabaseError, type DrizzleDatabaseEffect, schema} from "../database"
import {authorName, paginate} from "../database/helpers"

interface PostInfoFields {
  readonly id: string
  readonly userId: string
  readonly sectionId: string
  readonly title: string
  readonly status: PostStatus
  readonly isPinned: boolean
  readonly voteScore: number
  readonly commentCount: number
  readonly viewCount: number
  readonly createdAt: Date
  readonly updatedAt: Date
  readonly authorName: string
}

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

      return Post.of({
        list: opts =>
          Effect.gen(function* () {
            const limit = opts.limit ?? 20
            const rows = yield* db(d =>
              d.query.posts.findMany({
                where: {
                  ...(opts.sectionId ? {section_id: opts.sectionId} : {}),
                  status: opts.status ?? {in: ["active", "locked"] as const},
                  ...(opts.cursor ? {id: {lt: opts.cursor}} : {}),
                },
                with: {user: {with: {profile: true}}},
                orderBy: {createdAt: "desc"},
                limit: limit + 1,
              })
            )
            return paginate(
              rows.map(
                r =>
                  new PostInfo({
                    id: r.id,
                    userId: r.user_id,
                    sectionId: r.section_id,
                    title: r.title,
                    status: r.status,
                    isPinned: r.is_pinned,
                    voteScore: r.vote_score,
                    commentCount: r.comment_count,
                    viewCount: r.view_count,
                    createdAt: r.createdAt,
                    updatedAt: r.updatedAt,
                    authorName: authorName(r.user!),
                  })
              ),
              limit,
              r => r.id
            )
          }),

        get: id =>
          Effect.gen(function* () {
            const row = yield* db(d =>
              d.query.posts.findFirst({
                where: {id},
                with: {user: {with: {profile: true}}, section: true, tags: true},
              })
            )
            if (!row) return yield* new PostError({reason: "not_found", message: "Post not found"})
            return new PostDetail({
              id: row.id,
              userId: row.user_id,
              sectionId: row.section_id,
              title: row.title,
              content: row.content,
              status: row.status,
              isPinned: row.is_pinned,
              voteScore: row.vote_score,
              commentCount: row.comment_count,
              viewCount: row.view_count,
              lastReplyAt: row.last_reply_at,
              createdAt: row.createdAt,
              updatedAt: row.updatedAt,
              authorName: authorName(row.user!),
              authorAvatarUrl: row.user!.profile?.avatar_url ?? null,
              sectionName: row.section!.name,
              tags: row.tags.map(t => ({id: t.id, name: t.name})),
            })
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
            const id = Array.head(rows).pipe(Option.getOrThrow).id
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
            if (!opts?.bypassOwnership) {
              const post = yield* db(d =>
                d.query.posts.findFirst({where: {id}, columns: {id: true, user_id: true}})
              )
              if (!post)
                return yield* new PostError({reason: "not_found", message: "Post not found"})
              if (post.user_id !== userId)
                return yield* new PostError({reason: "forbidden", message: "Not the post owner"})
            }
            const set = pickDefined({title: updates.title, content: updates.content})
            if (Object.keys(set).length > 0) {
              yield* db(d => d.update(schema.posts).set(set).where(eq(schema.posts.id, id)))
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
            if (!opts?.bypassOwnership) {
              const post = yield* db(d =>
                d.query.posts.findFirst({where: {id}, columns: {id: true, user_id: true}})
              )
              if (!post)
                return yield* new PostError({reason: "not_found", message: "Post not found"})
              if (post.user_id !== userId)
                return yield* new PostError({reason: "forbidden", message: "Not the post owner"})
            }
            yield* db(drizzle => drizzle.delete(schema.posts).where(eq(schema.posts.id, id)))
          }),

        pin: id => setPostFlag(db, id, {is_pinned: true}),
        unpin: id => setPostFlag(db, id, {is_pinned: false}),
        lock: id => setPostFlag(db, id, {status: "locked"}),
        unlock: id => setPostFlag(db, id, {status: "active"}),

        incrementViewCount: id =>
          db(drizzle =>
            drizzle
              .update(schema.posts)
              .set({view_count: sql`${schema.posts.view_count} + 1`})
              .where(eq(schema.posts.id, id))
          ).pipe(Effect.asVoid),

        saveDraft: (userId, data) => {
          const id = v7()
          const idBlob = uuidParse(id)
          const now = Date.now()
          return Effect.gen(function* () {
            const rows = yield* db(drizzle =>
              drizzle.all<{id: unknown}>(sql`
                INSERT INTO post_drafts (id, user_id, section_id, title, content, created_at, updated_at)
                SELECT ${idBlob}, ${userId}, ${data.sectionId ?? null}, ${data.title ?? null}, ${data.content ?? null}, ${now}, ${now}
                WHERE (SELECT count(*) FROM post_drafts WHERE user_id = ${userId}) < 20
                RETURNING id
              `)
            )
            if (rows.length === 0)
              return yield* new PostError({reason: "limit_reached", message: "Draft limit reached"})
            return {id}
          })
        },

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
          ).pipe(Effect.map(rows => rows.map(r => new DraftInfo(r)))),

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

export class PostInfo extends Data.Class<PostInfoFields> {}

export class PostDetail extends Data.Class<
  PostInfoFields & {
    readonly content: string
    readonly lastReplyAt: number | null
    readonly authorAvatarUrl: string | null
    readonly sectionName: string
    readonly tags: ReadonlyArray<{readonly id: string; readonly name: string}>
  }
> {}

export class DraftInfo extends Data.Class<{
  readonly id: string
  readonly sectionId: string | null
  readonly title: string | null
  readonly content: string | null
  readonly updatedAt: Date
}> {}

const setPostFlag = (
  db: DrizzleDatabaseEffect,
  id: string,
  set: Partial<{is_pinned: boolean; status: PostStatus}>
) =>
  Effect.gen(function* () {
    const post = yield* db(d => d.query.posts.findFirst({where: {id}}))
    if (!post) return yield* new PostError({reason: "not_found", message: "Post not found"})
    yield* db(d => d.update(schema.posts).set(set).where(eq(schema.posts.id, id)))
  })

export class PostError extends Schema.TaggedErrorClass<PostError>()("PostError", {
  reason: Schema.Literals(["not_found", "forbidden", "locked", "limit_reached"]),
  message: Schema.String,
}) {}
