import {Schema} from "effect"
import {HttpApiEndpoint, HttpApiGroup} from "effect/unstable/httpapi"

const SearchPostResult = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  content: Schema.String,
  authorName: Schema.String,
  sectionName: Schema.String,
  commentCount: Schema.Number,
  createdAt: Schema.Number,
})

const SearchUserResult = Schema.Struct({
  id: Schema.String,
  username: Schema.String,
  displayName: Schema.NullOr(Schema.String),
  avatarUrl: Schema.NullOr(Schema.String),
})

const SearchTagResult = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  postCount: Schema.Number,
})

export const SearchGroup = HttpApiGroup.make("Search")
  .add(
    HttpApiEndpoint.get("searchPosts", "/posts", {
      query: Schema.Struct({
        q: Schema.String.check(Schema.isMinLength(2)).check(Schema.isMaxLength(100)),
        sectionId: Schema.optional(Schema.String),
        limit: Schema.optional(Schema.NumberFromString),
        offset: Schema.optional(Schema.NumberFromString),
      }),
      success: Schema.Array(SearchPostResult),
    })
  )
  .add(
    HttpApiEndpoint.get("searchUsers", "/users", {
      query: Schema.Struct({
        q: Schema.String.check(Schema.isMinLength(2)).check(Schema.isMaxLength(100)),
      }),
      success: Schema.Array(SearchUserResult),
    })
  )
  .add(
    HttpApiEndpoint.get("searchTags", "/tags", {
      query: Schema.Struct({
        q: Schema.String.check(Schema.isMinLength(2)).check(Schema.isMaxLength(100)),
      }),
      success: Schema.Array(SearchTagResult),
    })
  )
  .prefix("/api/search")
