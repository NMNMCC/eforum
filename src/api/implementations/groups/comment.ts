import {Effect} from "effect"
import {HttpApiBuilder, HttpApiError} from "effect/unstable/httpapi"

import {Comment} from "../../../services/comment"
import {Guard} from "../../../services/guard"
import {Moderation} from "../../../services/moderation"
import {Post} from "../../../services/post"
import {RateLimit} from "../../../services/ratelimit"
import {Api} from "../../interfaces"
import {CurrentSession} from "../../interfaces/middlewares/auth"
import {databaseErrors} from "../errors"

export const CommentGroup = HttpApiBuilder.group(Api, "Comment", handlers =>
  Effect.gen(function* () {
    const comment = yield* Comment
    const guard = yield* Guard
    const moderation = yield* Moderation
    const postService = yield* Post
    const rl = yield* RateLimit

    return handlers
      .handle("listComments", ({query}) =>
        Effect.gen(function* () {
          const result = yield* comment.list(query.postId, {
            ...(query.cursor !== undefined && {cursor: query.cursor}),
            ...(query.limit !== undefined && {limit: query.limit}),
          })
          return {
            data: result.data.map(c => ({
              id: c.id,
              postId: c.postId,
              authorId: c.userId,
              authorName: c.authorName,
              authorAvatarUrl: c.authorAvatarUrl,
              content: c.content,
              parentId: c.parentId,
              quoteId: c.quoteId,
              floor: c.floor,
              upVotes: Math.max(0, c.voteScore),
              downVotes: Math.max(0, -c.voteScore),
              createdAt: c.createdAt instanceof Date ? c.createdAt.getTime() : Number(c.createdAt),
              updatedAt: c.updatedAt instanceof Date ? c.updatedAt.getTime() : Number(c.updatedAt),
            })),
            cursor: result.cursor,
          }
        }).pipe(Effect.catchTags(databaseErrors))
      )
      .handle("createComment", ({payload}) =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession
          const {allowed} = yield* rl.check(`comment:create:${userId}`, 10, 60)
          if (!allowed) return yield* Effect.fail(new HttpApiError.BadRequest())
          const contentCheck = yield* moderation.checkContent(payload.content)
          if (!contentCheck.clean) return yield* Effect.fail(new HttpApiError.BadRequest())
          return yield* comment.create(userId, {
            postId: payload.postId,
            content: payload.content,
            ...(payload.parentId !== undefined && {parentId: payload.parentId}),
            ...(payload.quoteId !== undefined && {quoteId: payload.quoteId}),
          })
        }).pipe(
          Effect.catchTags({
            CommentError: () => Effect.fail(new HttpApiError.BadRequest()),
            ...databaseErrors,
          })
        )
      )
      .handle("updateComment", ({params, payload}) =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession
          const c = yield* comment.get(params.id)
          const p = yield* postService.get(c.postId)
          const {isPrivileged} = yield* guard.authorizeContent(
            userId,
            "comment",
            "update",
            c.userId,
            p.sectionId
          )
          const contentCheck = yield* moderation.checkContent(payload.content)
          if (!contentCheck.clean) return yield* Effect.fail(new HttpApiError.BadRequest())
          return yield* comment.update(userId, params.id, payload.content, {
            bypassOwnership: isPrivileged,
          })
        }).pipe(
          Effect.catchTags({
            GuardError: () => Effect.fail(new HttpApiError.Forbidden()),
            CommentError: e =>
              e.reason === "not_found"
                ? Effect.fail(new HttpApiError.NotFound())
                : Effect.fail(new HttpApiError.BadRequest()),
            PostError: () => Effect.fail(new HttpApiError.NotFound()),
            ...databaseErrors,
          })
        )
      )
      .handle("removeComment", ({params}) =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession
          const c = yield* comment.get(params.id)
          const p = yield* postService.get(c.postId)
          const {isPrivileged} = yield* guard.authorizeContent(
            userId,
            "comment",
            "remove",
            c.userId,
            p.sectionId
          )
          return yield* comment.remove(userId, params.id, {bypassOwnership: isPrivileged})
        }).pipe(
          Effect.catchTags({
            GuardError: () => Effect.fail(new HttpApiError.Forbidden()),
            CommentError: e =>
              e.reason === "not_found"
                ? Effect.fail(new HttpApiError.NotFound())
                : Effect.fail(new HttpApiError.BadRequest()),
            PostError: () => Effect.fail(new HttpApiError.NotFound()),
            ...databaseErrors,
          })
        )
      )
  })
)
