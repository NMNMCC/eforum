import {Effect, Option} from "effect"
import {Headers, HttpRouter, HttpServerRequest, HttpServerResponse} from "effect/unstable/http"

import {Auth} from "../../../services/auth"
import {RateLimit} from "../../../services/ratelimit"

export const AuthRoutes = HttpRouter.use(router =>
  Effect.gen(function* () {
    const auth = yield* Auth
    const rl = yield* RateLimit
    yield* router.add(
      "*",
      "/auth/*",
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest
        const ip = Option.getOrElse(
          Headers.get(request.headers, "cf-connecting-ip"),
          () => "unknown"
        )

        const {allowed} = yield* rl.check(`auth:${ip}`, 20, 60)
        if (!allowed) {
          return HttpServerResponse.jsonUnsafe({error: "Too many requests"}, {status: 429})
        }

        const web = yield* HttpServerRequest.toWeb(request)
        const response = yield* auth(a => a.handler(web))
        return HttpServerResponse.fromWeb(response)
      }).pipe(
        Effect.catchTag("AuthError", () =>
          Effect.succeed(HttpServerResponse.jsonUnsafe({error: "Internal error"}, {status: 500}))
        )
      )
    )
  })
)
