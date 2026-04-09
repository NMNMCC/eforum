import {Effect, Layer} from "effect"
import {HttpServerRequest} from "effect/unstable/http"
import {HttpApiError} from "effect/unstable/httpapi"

import {Auth} from "../../../services/auth"
import {Ban} from "../../../services/ban"
import {AuthMiddleware, CurrentSession} from "../../interfaces/middlewares/auth"

export const AuthMiddlewareLive = Layer.effect(
  AuthMiddleware,
  Effect.gen(function* () {
    const auth = yield* Auth
    const ban = yield* Ban
    return AuthMiddleware.of({
      bearer: next =>
        Effect.gen(function* () {
          const request = yield* HttpServerRequest.HttpServerRequest
          const result = yield* auth(a => a.api.getSession({headers: request.headers})).pipe(
            Effect.catchTag("AuthError", () => Effect.succeed(null))
          )
          if (!result) return yield* new HttpApiError.Unauthorized()
          const isBanned = yield* ban
            .isBanned(result.user.id)
            .pipe(Effect.catchTag("DatabaseError", () => Effect.succeed(false)))
          if (isBanned) return yield* new HttpApiError.Forbidden()
          return yield* next.pipe(Effect.provideService(CurrentSession, result))
        }),
    })
  })
)
