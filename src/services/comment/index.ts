import {Effect, Layer, ServiceMap} from "effect"
import {eq, sql} from "drizzle-orm"
import {parse} from "uuid"

import {Database, DatabaseError, schema} from "../database"
import {authorName, paginate} from "../database/helpers"
import {CommentError} from "./errors"
import type {CommentInfo} from "./types"

export {CommentError} from "./errors"
export type {CommentInfo} from "./types"

const mapComment = (r: {
  id: string
  post_id: string
  user_id: string
  parent_id: string | null
  quote_id: string | null
  content: string
  floor: number
  status: string
  vote_score: number
  createdAt: Date
  updatedAt: Date
  user: {
    name: string
    profile: {display_name: string | null; avatar_url: string | null} | null
  } | null
}): CommentInfo => ({
  id: r.id,
  postId: r.post_id,
  userId: r.user_id,
  parentId: r.parent_id,
  quoteId: r.quote_id,
  content: r.content,
  floor: r.floor,
  status: r.status as CommentInfo["status"],
  voteScore: r.vote_score,
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
  authorName: authorName(r.user!),
  authorAvatarUrl: r.user?.profile?.avatar_url ?? null,
})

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

      return Comment.of({
        get: id =>
          Effect.gen(function* () {
            const row = yield* db(d =>
              d.query.comments.findFirst({where: {id}, with: {user: {with: {profile: true}}}})
            )
            if (!row)
              return yield* new CommentError({reason: "not_found", message: "Comment not found"})
            return mapComment(row)
          }),

        list: (postId, opts) =>
          Effect.gen(function* () {
            const limit = opts?.limit ?? 20
            const rows = yield* db(d =>
              d.query.comments.findMany({
                where: {post_id: postId, ...(opts?.cursor ? {id: {gt: opts.cursor}} : {})},
                with: {user: {with: {profile: true}}},
                orderBy: {floor: "asc"},
                limit: limit + 1,
              })
            )
            return paginate(rows.map(mapComment), limit, r => r.id)
          }),

        create: (userId, data) =>
          Effect.gen(function* () {
            const post = yield* db(d =>
              d.query.posts.findFirst({where: {id: data.postId}, columns: {id: true, status: true}})
            )
            if (!post)
              return yield* new CommentError({reason: "not_found", message: "Post not found"})
            if (post.status === "locked") {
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
                  floor: sql`(SELECT coalesce(max(${schema.comments.floor}), 0) + 1 FROM ${schema.comments} WHERE ${schema.comments.post_id} = ${parse(data.postId)})`,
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
            if (!opts?.bypassOwnership) {
              const comment = yield* db(d =>
                d.query.comments.findFirst({where: {id}, columns: {id: true, user_id: true}})
              )
              if (!comment)
                return yield* new CommentError({reason: "not_found", message: "Comment not found"})
              if (comment.user_id !== userId)
                return yield* new CommentError({
                  reason: "forbidden",
                  message: "Not the comment owner",
                })
            }
            yield* db(drizzle =>
              drizzle.update(schema.comments).set({content}).where(eq(schema.comments.id, id))
            )
          }),

        remove: (userId, id, opts) =>
          Effect.gen(function* () {
            if (!opts?.bypassOwnership) {
              const comment = yield* db(d =>
                d.query.comments.findFirst({where: {id}, columns: {id: true, user_id: true}})
              )
              if (!comment)
                return yield* new CommentError({reason: "not_found", message: "Comment not found"})
              if (comment.user_id !== userId)
                return yield* new CommentError({
                  reason: "forbidden",
                  message: "Not the comment owner",
                })
            }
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
