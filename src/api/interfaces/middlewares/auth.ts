import {ServiceMap} from "effect"
import {HttpApiError, HttpApiMiddleware, HttpApiSecurity} from "effect/unstable/httpapi"

import type {RawAuth} from "../../../services/auth"

export type Session = NonNullable<Awaited<ReturnType<RawAuth["api"]["getSession"]>>>

export class CurrentSession extends ServiceMap.Service<CurrentSession, Session>()(
  "eforum/api/interfaces/middlewares/auth/CurrentSession"
) {}

export class AuthMiddleware extends HttpApiMiddleware.Service<
  AuthMiddleware,
  {provides: CurrentSession}
>()("AuthMiddleware", {
  error: [HttpApiError.Unauthorized, HttpApiError.Forbidden],
  security: {bearer: HttpApiSecurity.bearer},
}) {}
