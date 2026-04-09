import {Effect, Layer} from "effect"
import {HttpServerRequest} from "effect/unstable/http"
import {HttpApiError} from "effect/unstable/httpapi"

import {Auth} from "../../../services/auth"
import {Ban} from "../../../services/ban"
import {Role} from "../../../services/role"
import {AdminMiddleware} from "../../interfaces/middlewares/admin"
import {CurrentSession} from "../../interfaces/middlewares/auth"

export const AdminMiddlewareLive = Layer.effect(
  AdminMiddleware,
  Effect.gen(function* () {
    const auth = yield* Auth
    const ban = yield* Ban
    const role = yield* Role
    return AdminMiddleware.of({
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
          const isAdmin = yield* role
            .check(result.user.id, "admin")
            .pipe(Effect.catchTag("DatabaseError", () => Effect.succeed(false)))
          if (!isAdmin) return yield* new HttpApiError.Forbidden()

          return yield* next.pipe(Effect.provideService(CurrentSession, result))
        }),
    })
  })
)
