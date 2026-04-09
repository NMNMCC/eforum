import {Effect, Option} from "effect"
import {Headers, HttpServerRequest} from "effect/unstable/http"
import {HttpApiBuilder, HttpApiError} from "effect/unstable/httpapi"

import {RateLimit} from "../../../services/ratelimit"
import {Search} from "../../../services/search"
import {Api} from "../../interfaces"
import {databaseErrors} from "../errors"

export const SearchGroup = HttpApiBuilder.group(Api, "Search", handlers =>
  Effect.gen(function* () {
    const search = yield* Search
    const rl = yield* RateLimit

    return handlers
      .handle("searchPosts", ({query}) =>
        Effect.gen(function* () {
          const request = yield* HttpServerRequest.HttpServerRequest
          const ip = Option.getOrElse(
            Headers.get(request.headers, "cf-connecting-ip"),
            () => "unknown"
          )
          const {allowed} = yield* rl.check(`search:${ip}`, 30, 60)
          if (!allowed) return yield* Effect.fail(new HttpApiError.BadRequest())
          const results = yield* search.searchPosts(query.q, {
            ...(query.sectionId !== undefined && {sectionId: query.sectionId}),
            ...(query.limit !== undefined && {limit: query.limit}),
            ...(query.offset !== undefined && {offset: query.offset}),
          })
          return results.map(r => ({
            id: r.id,
            title: r.title,
            content: r.snippet ?? "",
            authorName: r.authorName,
            sectionName: r.sectionName,
            commentCount: r.commentCount,
            createdAt: r.createdAt instanceof Date ? r.createdAt.getTime() : Number(r.createdAt),
          }))
        }).pipe(Effect.catchTags(databaseErrors))
      )
      .handle("searchUsers", ({query}) =>
        Effect.gen(function* () {
          const request = yield* HttpServerRequest.HttpServerRequest
          const ip = Option.getOrElse(
            Headers.get(request.headers, "cf-connecting-ip"),
            () => "unknown"
          )
          const {allowed} = yield* rl.check(`search:${ip}`, 30, 60)
          if (!allowed) return yield* Effect.fail(new HttpApiError.BadRequest())
          const results = yield* search.searchUsers(query.q)
          return results.map(r => ({
            id: r.userId,
            username: r.username,
            displayName: r.displayName,
            avatarUrl: r.avatarUrl,
          }))
        }).pipe(Effect.catchTags(databaseErrors))
      )
      .handle("searchTags", ({query}) =>
        Effect.gen(function* () {
          const request = yield* HttpServerRequest.HttpServerRequest
          const ip = Option.getOrElse(
            Headers.get(request.headers, "cf-connecting-ip"),
            () => "unknown"
          )
          const {allowed} = yield* rl.check(`search:${ip}`, 30, 60)
          if (!allowed) return yield* Effect.fail(new HttpApiError.BadRequest())
          return yield* search.searchTags(query.q)
        }).pipe(Effect.catchTags(databaseErrors))
      )
  })
)
