import {Effect} from "effect"
import {HttpApiBuilder} from "effect/unstable/httpapi"

import {Moderation} from "../../../services/moderation"
import {Api} from "../../interfaces"
import {CurrentSession} from "../../interfaces/middlewares/auth"
import {databaseErrors} from "../errors"

export const ReportGroup = HttpApiBuilder.group(Api, "Report", handlers =>
  Effect.gen(function* () {
    const moderation = yield* Moderation

    return handlers.handle("submitReport", ({payload}) =>
      Effect.gen(function* () {
        const {
          user: {id: userId},
        } = yield* CurrentSession
        return yield* moderation.report(userId, payload)
      }).pipe(Effect.catchTags(databaseErrors))
    )
  })
)
