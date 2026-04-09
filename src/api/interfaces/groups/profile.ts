import {Schema} from "effect"
import {HttpApiEndpoint, HttpApiError, HttpApiGroup} from "effect/unstable/httpapi"

import {AuthMiddleware} from "../middlewares/auth"

const ProfileResponse = Schema.Struct({
  id: Schema.String,
  username: Schema.String,
  displayName: Schema.NullOr(Schema.String),
  avatarUrl: Schema.NullOr(Schema.String),
  bio: Schema.NullOr(Schema.String),
  signature: Schema.NullOr(Schema.String),
  postCount: Schema.Number,
  commentCount: Schema.Number,
  points: Schema.Number,
  level: Schema.Number,
  createdAt: Schema.Number,
})

export const ProfileGroup = HttpApiGroup.make("Profile")
  .add(
    HttpApiEndpoint.get("getMyProfile", "/me", {
      success: ProfileResponse,
      error: [HttpApiError.InternalServerError, HttpApiError.NotFound],
    }).middleware(AuthMiddleware)
  )
  .add(
    HttpApiEndpoint.patch("updateProfile", "/me", {
      payload: Schema.Struct({
        displayName: Schema.optional(Schema.String.check(Schema.isMaxLength(50))),
        avatarUrl: Schema.optional(Schema.String.check(Schema.isMaxLength(2000))),
        bio: Schema.optional(Schema.String.check(Schema.isMaxLength(500))),
        signature: Schema.optional(Schema.String.check(Schema.isMaxLength(200))),
      }),
      success: Schema.Void,
    }).middleware(AuthMiddleware)
  )
  .add(
    HttpApiEndpoint.get("getProfile", "/:userId", {
      params: Schema.Struct({userId: Schema.String}),
      success: ProfileResponse,
      error: [HttpApiError.InternalServerError, HttpApiError.NotFound],
    })
  )
  .prefix("/api/profile")
