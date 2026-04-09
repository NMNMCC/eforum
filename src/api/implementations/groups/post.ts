import {Effect} from "effect"
import {HttpApiBuilder, HttpApiError} from "effect/unstable/httpapi"

import {Guard} from "../../../services/guard"
import {Moderation} from "../../../services/moderation"
import {Post} from "../../../services/post"
import {RateLimit} from "../../../services/ratelimit"
import {Api} from "../../interfaces"
import {CurrentSession} from "../../interfaces/middlewares/auth"
import {databaseErrors, postErrors} from "../errors"

export const PostGroup = HttpApiBuilder.group(Api, "Post", handlers =>
  Effect.gen(function* () {
    const post = yield* Post
    const guard = yield* Guard
    const rl = yield* RateLimit
    const moderation = yield* Moderation

    return handlers
      .handle("listPosts", ({query}) =>
        Effect.gen(function* () {
          const result = yield* post.list({
            ...(query.sectionId !== undefined && {sectionId: query.sectionId}),
            ...(query.cursor !== undefined && {cursor: query.cursor}),
            ...(query.limit !== undefined && {limit: query.limit}),
          })
          return {
            data: result.data.map(p => ({
              id: p.id,
              sectionId: p.sectionId,
              authorId: p.userId,
              authorName: p.authorName,
              title: p.title,
              content: "",
              isPinned: p.isPinned,
              isLocked: p.status === "locked",
              viewCount: p.viewCount,
              upVotes: Math.max(0, p.voteScore),
              downVotes: Math.max(0, -p.voteScore),
              commentCount: p.commentCount,
              tags: [] as Array<{id: string; name: string}>,
              createdAt: p.createdAt instanceof Date ? p.createdAt.getTime() : Number(p.createdAt),
              updatedAt: p.updatedAt instanceof Date ? p.updatedAt.getTime() : Number(p.updatedAt),
            })),
            cursor: result.cursor,
          }
        }).pipe(Effect.catchTags(databaseErrors))
      )
      .handle("getPost", ({params}) =>
        Effect.gen(function* () {
          const result = yield* post.get(params.id)
          yield* post.incrementViewCount(params.id).pipe(Effect.ignore)
          return {
            id: result.id,
            sectionId: result.sectionId,
            sectionName: result.sectionName,
            authorId: result.userId,
            authorName: result.authorName,
            authorAvatarUrl: result.authorAvatarUrl,
            title: result.title,
            content: result.content,
            isPinned: result.isPinned,
            isLocked: result.status === "locked",
            viewCount: result.viewCount,
            upVotes: Math.max(0, result.voteScore),
            downVotes: Math.max(0, -result.voteScore),
            commentCount: result.commentCount,
            tags: result.tags,
            createdAt:
              result.createdAt instanceof Date
                ? result.createdAt.getTime()
                : Number(result.createdAt),
            updatedAt:
              result.updatedAt instanceof Date
                ? result.updatedAt.getTime()
                : Number(result.updatedAt),
          }
        }).pipe(
          Effect.catchTags({
            PostError: () => Effect.fail(new HttpApiError.NotFound()),
            ...databaseErrors,
          })
        )
      )
      .handle("createPost", ({payload}) =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession
          const {allowed} = yield* rl.check(`post:create:${userId}`, 5, 60)
          if (!allowed) return yield* Effect.fail(new HttpApiError.BadRequest())
          const contentCheck = yield* moderation.checkContent(`${payload.title} ${payload.content}`)
          if (!contentCheck.clean) return yield* Effect.fail(new HttpApiError.BadRequest())
          return yield* post.create(userId, {
            sectionId: payload.sectionId,
            title: payload.title,
            content: payload.content,
            ...(payload.tagIds !== undefined && {tagIds: [...payload.tagIds]}),
          })
        }).pipe(Effect.catchTags(databaseErrors))
      )
      .handle("updatePost", ({params, payload}) =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession
          const existing = yield* post.get(params.id)
          const {isPrivileged} = yield* guard.authorizeContent(
            userId,
            "post",
            "update",
            existing.userId,
            existing.sectionId
          )
          const parts = [payload.title, payload.content].filter(Boolean).join(" ")
          if (parts) {
            const contentCheck = yield* moderation.checkContent(parts)
            if (!contentCheck.clean) return yield* Effect.fail(new HttpApiError.BadRequest())
          }
          return yield* post.update(
            userId,
            params.id,
            {
              ...(payload.title !== undefined && {title: payload.title}),
              ...(payload.content !== undefined && {content: payload.content}),
              ...(payload.tagIds !== undefined && {tagIds: [...payload.tagIds]}),
            },
            {bypassOwnership: isPrivileged}
          )
        }).pipe(
          Effect.catchTags({
            GuardError: () => Effect.fail(new HttpApiError.Forbidden()),
            ...postErrors,
          })
        )
      )
      .handle("removePost", ({params}) =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession
          const existing = yield* post.get(params.id)
          const {isPrivileged} = yield* guard.authorizeContent(
            userId,
            "post",
            "remove",
            existing.userId,
            existing.sectionId
          )
          return yield* post.remove(userId, params.id, {bypassOwnership: isPrivileged})
        }).pipe(
          Effect.catchTags({
            GuardError: () => Effect.fail(new HttpApiError.Forbidden()),
            ...postErrors,
          })
        )
      )
      .handle("pinPost", ({params}) =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession
          const existing = yield* post.get(params.id)
          yield* guard.requireModerationAction(userId, "pin", existing.sectionId)
          yield* post.pin(params.id)
        }).pipe(
          Effect.catchTags({
            GuardError: () => Effect.fail(new HttpApiError.Forbidden()),
            PostError: () => Effect.fail(new HttpApiError.NotFound()),
            ...databaseErrors,
          })
        )
      )
      .handle("lockPost", ({params}) =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession
          const existing = yield* post.get(params.id)
          yield* guard.requireModerationAction(userId, "lock", existing.sectionId)
          yield* post.lock(params.id)
        }).pipe(
          Effect.catchTags({
            GuardError: () => Effect.fail(new HttpApiError.Forbidden()),
            PostError: () => Effect.fail(new HttpApiError.NotFound()),
            ...databaseErrors,
          })
        )
      )
      .handle("listDrafts", () =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession
          const drafts = yield* post.listDrafts(userId)
          return drafts.map(d => ({
            id: d.id,
            sectionId: d.sectionId,
            title: d.title,
            content: d.content,
            createdAt: d.updatedAt instanceof Date ? d.updatedAt.getTime() : Number(d.updatedAt),
            updatedAt: d.updatedAt instanceof Date ? d.updatedAt.getTime() : Number(d.updatedAt),
          }))
        }).pipe(Effect.catchTags(databaseErrors))
      )
      .handle("saveDraft", ({payload}) =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession
          return yield* post.saveDraft(userId, {
            ...(payload.sectionId !== undefined && {sectionId: payload.sectionId}),
            ...(payload.title !== undefined && {title: payload.title}),
            ...(payload.content !== undefined && {content: payload.content}),
          })
        }).pipe(
          Effect.catchTags({
            PostError: () => Effect.fail(new HttpApiError.BadRequest()),
            ...databaseErrors,
          })
        )
      )
      .handle("deleteDraft", ({params}) =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession
          return yield* post.deleteDraft(userId, params.id)
        }).pipe(Effect.catchTags(databaseErrors))
      )
  })
)
