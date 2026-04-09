import {Schema} from "effect"
import {HttpApiEndpoint, HttpApiError, HttpApiGroup} from "effect/unstable/httpapi"

import {AuthMiddleware} from "../middlewares/auth"

const SectionResponse = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  description: Schema.NullOr(Schema.String),
  parentId: Schema.NullOr(Schema.String),
  sortOrder: Schema.Number,
  rules: Schema.NullOr(Schema.String),
  postCount: Schema.Number,
  createdAt: Schema.Number,
})

export const SectionGroup = HttpApiGroup.make("Section")
  .add(HttpApiEndpoint.get("listSections", "/", {success: Schema.Array(SectionResponse)}))
  .add(HttpApiEndpoint.get("getSectionTree", "/tree", {success: Schema.Unknown}))
  .add(
    HttpApiEndpoint.get("getSection", "/:id", {
      params: Schema.Struct({id: Schema.String}),
      success: SectionResponse,
      error: HttpApiError.NotFound,
    })
  )
  .add(
    HttpApiEndpoint.post("createSection", "/", {
      payload: Schema.Struct({
        name: Schema.String,
        description: Schema.optional(Schema.String),
        parentId: Schema.optional(Schema.String),
        sortOrder: Schema.optional(Schema.Number),
        rules: Schema.optional(Schema.String),
      }),
      success: Schema.Struct({id: Schema.String}),
      error: HttpApiError.Forbidden,
    }).middleware(AuthMiddleware)
  )
  .add(
    HttpApiEndpoint.patch("updateSection", "/:id", {
      params: Schema.Struct({id: Schema.String}),
      payload: Schema.Struct({
        name: Schema.optional(Schema.String),
        description: Schema.optional(Schema.String),
        sortOrder: Schema.optional(Schema.Number),
        rules: Schema.optional(Schema.String),
      }),
      success: Schema.Void,
      error: HttpApiError.Forbidden,
    }).middleware(AuthMiddleware)
  )
  .add(
    HttpApiEndpoint.delete("removeSection", "/:id", {
      params: Schema.Struct({id: Schema.String}),
      success: Schema.Void,
      error: HttpApiError.Forbidden,
    }).middleware(AuthMiddleware)
  )
  .prefix("/api/sections")
