import {Schema} from "effect"
import {HttpApiEndpoint, HttpApiError, HttpApiGroup} from "effect/unstable/httpapi"

import {AuthMiddleware} from "../middlewares/auth"

const PostResponse = Schema.Struct({
  id: Schema.String,
  sectionId: Schema.String,
  authorId: Schema.String,
  authorName: Schema.String,
  title: Schema.String,
  content: Schema.String,
  isPinned: Schema.Boolean,
  isLocked: Schema.Boolean,
  viewCount: Schema.Number,
  upVotes: Schema.Number,
  downVotes: Schema.Number,
  commentCount: Schema.Number,
  tags: Schema.Array(Schema.Struct({id: Schema.String, name: Schema.String})),
  createdAt: Schema.Number,
  updatedAt: Schema.Number,
})

const PostDetailResponse = Schema.Struct({
  id: Schema.String,
  sectionId: Schema.String,
  sectionName: Schema.String,
  authorId: Schema.String,
  authorName: Schema.String,
  authorAvatarUrl: Schema.NullOr(Schema.String),
  title: Schema.String,
  content: Schema.String,
  isPinned: Schema.Boolean,
  isLocked: Schema.Boolean,
  viewCount: Schema.Number,
  upVotes: Schema.Number,
  downVotes: Schema.Number,
  commentCount: Schema.Number,
  tags: Schema.Array(Schema.Struct({id: Schema.String, name: Schema.String})),
  createdAt: Schema.Number,
  updatedAt: Schema.Number,
})

const DraftResponse = Schema.Struct({
  id: Schema.String,
  sectionId: Schema.NullOr(Schema.String),
  title: Schema.NullOr(Schema.String),
  content: Schema.NullOr(Schema.String),
  createdAt: Schema.Number,
  updatedAt: Schema.Number,
})

export const PostGroup = HttpApiGroup.make("Post")
  .add(
    HttpApiEndpoint.get("listPosts", "/", {
      query: Schema.Struct({
        sectionId: Schema.optional(Schema.String),
        cursor: Schema.optional(Schema.String),
        limit: Schema.optional(Schema.NumberFromString),
      }),
      success: Schema.Struct({
        data: Schema.Array(PostResponse),
        cursor: Schema.NullOr(Schema.String),
      }),
    })
  )
  .add(
    HttpApiEndpoint.get("getPost", "/:id", {
      params: Schema.Struct({id: Schema.String}),
      success: PostDetailResponse,
      error: HttpApiError.NotFound,
    })
  )
  .add(
    HttpApiEndpoint.post("createPost", "/", {
      payload: Schema.Struct({
        sectionId: Schema.String,
        title: Schema.String.check(Schema.isMinLength(1)).check(Schema.isMaxLength(200)),
        content: Schema.String.check(Schema.isMinLength(1)).check(Schema.isMaxLength(50000)),
        tagIds: Schema.optional(Schema.Array(Schema.String).check(Schema.isMaxLength(10))),
      }),
      success: Schema.Struct({id: Schema.String}),
    }).middleware(AuthMiddleware)
  )
  .add(
    HttpApiEndpoint.patch("updatePost", "/:id", {
      params: Schema.Struct({id: Schema.String}),
      payload: Schema.Struct({
        title: Schema.optional(
          Schema.String.check(Schema.isMinLength(1)).check(Schema.isMaxLength(200))
        ),
        content: Schema.optional(
          Schema.String.check(Schema.isMinLength(1)).check(Schema.isMaxLength(50000))
        ),
        tagIds: Schema.optional(Schema.Array(Schema.String).check(Schema.isMaxLength(10))),
      }),
      success: Schema.Void,
      error: [HttpApiError.NotFound, HttpApiError.Forbidden],
    }).middleware(AuthMiddleware)
  )
  .add(
    HttpApiEndpoint.delete("removePost", "/:id", {
      params: Schema.Struct({id: Schema.String}),
      success: Schema.Void,
      error: [HttpApiError.NotFound, HttpApiError.Forbidden],
    }).middleware(AuthMiddleware)
  )
  .add(
    HttpApiEndpoint.post("pinPost", "/:id/pin", {
      params: Schema.Struct({id: Schema.String}),
      success: Schema.Void,
      error: [HttpApiError.NotFound, HttpApiError.Forbidden],
    }).middleware(AuthMiddleware)
  )
  .add(
    HttpApiEndpoint.post("lockPost", "/:id/lock", {
      params: Schema.Struct({id: Schema.String}),
      success: Schema.Void,
      error: [HttpApiError.NotFound, HttpApiError.Forbidden],
    }).middleware(AuthMiddleware)
  )
  .add(
    HttpApiEndpoint.get("listDrafts", "/drafts", {success: Schema.Array(DraftResponse)}).middleware(
      AuthMiddleware
    )
  )
  .add(
    HttpApiEndpoint.post("saveDraft", "/drafts", {
      payload: Schema.Struct({
        sectionId: Schema.optional(Schema.String),
        title: Schema.optional(Schema.String),
        content: Schema.optional(Schema.String),
      }),
      success: Schema.Struct({id: Schema.String}),
      error: HttpApiError.BadRequest,
    }).middleware(AuthMiddleware)
  )
  .add(
    HttpApiEndpoint.delete("deleteDraft", "/drafts/:id", {
      params: Schema.Struct({id: Schema.String}),
      success: Schema.Void,
    }).middleware(AuthMiddleware)
  )
  .prefix("/api/posts")
