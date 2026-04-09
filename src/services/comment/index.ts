import {Effect, Layer, ServiceMap} from "effect"
import {and, asc, eq, sql} from "drizzle-orm"

import {Database, DatabaseError, schema} from "../database"
import {CommentError} from "./errors"
import type {CommentInfo} from "./types"

export {CommentError} from "./errors"
export type {CommentInfo} from "./types"

interface CommentShape {
  readonly get: (id: string) => Effect.Effect<CommentInfo, CommentError | DatabaseError>
  readonly list: (
    postId: string,
    opts?: {cursor?: string; limit?: number}
  ) => Effect.Effect<{data: CommentInfo[]; cursor: string | null}, DatabaseError>
  readonly create: (
    userId: string,
    data: {postId: string; content: string; parentId?: string; quoteId?: string}
  ) => Effect.Effect<{id: string; floor: number}, CommentError | DatabaseError>
  readonly update: (
    userId: string,
    id: string,
    content: string,
    opts?: {bypassOwnership?: boolean}
  ) => Effect.Effect<void, CommentError | DatabaseError>
  readonly remove: (
    userId: string,
    id: string,
    opts?: {bypassOwnership?: boolean}
  ) => Effect.Effect<void, CommentError | DatabaseError>
}

export class Comment extends ServiceMap.Service<Comment, CommentShape>()("eforum/Comment") {
  public static readonly layer = Layer.effect(
    Comment,
    Effect.gen(function* () {
      const db = yield* Database

      const assertOwnership = (userId: string, commentId: string) =>
        Effect.gen(function* () {
          const rows = yield* db(drizzle =>
            drizzle
              .select({id: schema.comments.id, userId: schema.comments.user_id})
              .from(schema.comments)
              .where(eq(schema.comments.id, commentId))
              .limit(1)
          )
          if (rows.length === 0) {
            return yield* new CommentError({reason: "not_found", message: "Comment not found"})
          }
          if (rows[0].userId !== userId) {
            return yield* new CommentError({reason: "forbidden", message: "Not the comment owner"})
          }
        })

      const infoFields = {
        id: schema.comments.id,
        postId: schema.comments.post_id,
        userId: schema.comments.user_id,
        parentId: schema.comments.parent_id,
        quoteId: schema.comments.quote_id,
        content: schema.comments.content,
        floor: schema.comments.floor,
        status: schema.comments.status,
        voteScore: schema.comments.vote_score,
        createdAt: schema.comments.createdAt,
        updatedAt: schema.comments.updatedAt,
      }

      return Comment.of({
        get: id =>
          Effect.gen(function* () {
            const rows = yield* db(drizzle =>
              drizzle
                .select({
                  ...infoFields,
                  authorName: sql<string>`coalesce(${schema.user_profiles.display_name}, ${schema.users.name})`,
                  authorAvatarUrl: schema.user_profiles.avatar_url,
                })
                .from(schema.comments)
                .innerJoin(schema.users, eq(schema.comments.user_id, schema.users.id))
                .leftJoin(
                  schema.user_profiles,
                  eq(schema.comments.user_id, schema.user_profiles.user_id)
                )
                .where(eq(schema.comments.id, id))
                .limit(1)
            )
            if (rows.length === 0) {
              return yield* new CommentError({reason: "not_found", message: "Comment not found"})
            }
            return rows[0]
          }),

        list: (postId, opts) =>
          Effect.gen(function* () {
            const limit = opts?.limit ?? 20
            const where = opts?.cursor
              ? and(
                  eq(schema.comments.post_id, postId),
                  sql`${schema.comments.id} > ${opts.cursor}`
                )
              : eq(schema.comments.post_id, postId)

            const rows = yield* db(drizzle =>
              drizzle
                .select({
                  ...infoFields,
                  authorName: sql<string>`coalesce(${schema.user_profiles.display_name}, ${schema.users.name})`,
                  authorAvatarUrl: schema.user_profiles.avatar_url,
                })
                .from(schema.comments)
                .innerJoin(schema.users, eq(schema.comments.user_id, schema.users.id))
                .leftJoin(
                  schema.user_profiles,
                  eq(schema.comments.user_id, schema.user_profiles.user_id)
                )
                .where(where)
                .orderBy(asc(schema.comments.floor))
                .limit(limit + 1)
            )

            const hasMore = rows.length > limit
            const data = hasMore ? rows.slice(0, limit) : rows
            const cursor = hasMore ? data[data.length - 1].id : null

            return {data, cursor}
          }),

        create: (userId, data) =>
          Effect.gen(function* () {
            // Check post exists and is not locked
            const postRows = yield* db(drizzle =>
              drizzle
                .select({id: schema.posts.id, status: schema.posts.status})
                .from(schema.posts)
                .where(eq(schema.posts.id, data.postId))
                .limit(1)
            )
            if (postRows.length === 0) {
              return yield* new CommentError({reason: "not_found", message: "Post not found"})
            }
            if (postRows[0].status === "locked") {
              return yield* new CommentError({reason: "post_locked", message: "Post is locked"})
            }

            // Insert comment with atomic floor calculation
            const rows = yield* db(drizzle =>
              drizzle
                .insert(schema.comments)
                .values({
                  post_id: data.postId,
                  user_id: userId,
                  parent_id: data.parentId,
                  quote_id: data.quoteId,
                  content: data.content,
                  floor: sql`(SELECT coalesce(max(${schema.comments.floor}), 0) + 1 FROM ${schema.comments} WHERE ${schema.comments.post_id} = ${data.postId})`,
                })
                .returning({id: schema.comments.id, floor: schema.comments.floor})
            )

            // Increment post comment_count
            yield* db(drizzle =>
              drizzle
                .update(schema.posts)
                .set({comment_count: sql`${schema.posts.comment_count} + 1`})
                .where(eq(schema.posts.id, data.postId))
            )

            return {id: rows[0].id, floor: rows[0].floor}
          }),

        update: (userId, id, content, opts) =>
          Effect.gen(function* () {
            if (!opts?.bypassOwnership) yield* assertOwnership(userId, id)
            yield* db(drizzle =>
              drizzle.update(schema.comments).set({content}).where(eq(schema.comments.id, id))
            )
          }),

        remove: (userId, id, opts) =>
          Effect.gen(function* () {
            if (!opts?.bypassOwnership) yield* assertOwnership(userId, id)
            yield* db(drizzle =>
              drizzle
                .update(schema.comments)
                .set({status: "deleted"})
                .where(eq(schema.comments.id, id))
            )
          }),
      })
    })
  )
}
