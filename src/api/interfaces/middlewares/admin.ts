import {HttpApiError, HttpApiMiddleware, HttpApiSecurity} from "effect/unstable/httpapi"

import {CurrentSession} from "./auth"

export class AdminMiddleware extends HttpApiMiddleware.Service<
  AdminMiddleware,
  {provides: CurrentSession}
>()("AdminMiddleware", {
  error: [HttpApiError.Unauthorized, HttpApiError.Forbidden],
  security: {bearer: HttpApiSecurity.bearer},
}) {}
