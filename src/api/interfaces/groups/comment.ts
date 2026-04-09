import {Schema} from "effect"
import {HttpApiEndpoint, HttpApiError, HttpApiGroup} from "effect/unstable/httpapi"

import {AuthMiddleware} from "../middlewares/auth"

const CommentResponse = Schema.Struct({
  id: Schema.String,
  postId: Schema.String,
  authorId: Schema.String,
  authorName: Schema.String,
  authorAvatarUrl: Schema.NullOr(Schema.String),
  content: Schema.String,
  parentId: Schema.NullOr(Schema.String),
  quoteId: Schema.NullOr(Schema.String),
  floor: Schema.Number,
  upVotes: Schema.Number,
  downVotes: Schema.Number,
  createdAt: Schema.Number,
  updatedAt: Schema.Number,
})

export const CommentGroup = HttpApiGroup.make("Comment")
  .add(
    HttpApiEndpoint.get("listComments", "/", {
      query: Schema.Struct({
        postId: Schema.String,
        cursor: Schema.optional(Schema.String),
        limit: Schema.optional(Schema.NumberFromString),
      }),
      success: Schema.Struct({
        data: Schema.Array(CommentResponse),
        cursor: Schema.NullOr(Schema.String),
      }),
    })
  )
  .add(
    HttpApiEndpoint.post("createComment", "/", {
      payload: Schema.Struct({
        postId: Schema.String,
        content: Schema.String.check(Schema.isMinLength(1)).check(Schema.isMaxLength(10000)),
        parentId: Schema.optional(Schema.String),
        quoteId: Schema.optional(Schema.String),
      }),
      success: Schema.Struct({id: Schema.String, floor: Schema.Number}),
    }).middleware(AuthMiddleware)
  )
  .add(
    HttpApiEndpoint.patch("updateComment", "/:id", {
      params: Schema.Struct({id: Schema.String}),
      payload: Schema.Struct({
        content: Schema.String.check(Schema.isMinLength(1)).check(Schema.isMaxLength(10000)),
      }),
      success: Schema.Void,
      error: [HttpApiError.NotFound, HttpApiError.Forbidden],
    }).middleware(AuthMiddleware)
  )
  .add(
    HttpApiEndpoint.delete("removeComment", "/:id", {
      params: Schema.Struct({id: Schema.String}),
      success: Schema.Void,
      error: [HttpApiError.NotFound, HttpApiError.Forbidden],
    }).middleware(AuthMiddleware)
  )
  .prefix("/api/comments")
