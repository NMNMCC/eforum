import {Effect} from "effect"
import {HttpApiBuilder, HttpApiError} from "effect/unstable/httpapi"

import {Vote} from "../../../services/vote"
import {Api} from "../../interfaces"
import {CurrentSession} from "../../interfaces/middlewares/auth"
import {databaseErrors} from "../errors"

const voteErrors = {
  VoteError: () => Effect.fail(new HttpApiError.BadRequest()),
  ...databaseErrors,
} as const

export const VoteGroup = HttpApiBuilder.group(Api, "Vote", handlers =>
  Effect.gen(function* () {
    const vote = yield* Vote

    return handlers
      .handle("castVote", ({payload}) =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession
          return yield* vote.cast(userId, payload.target, payload.targetId, payload.type)
        }).pipe(Effect.catchTags(voteErrors))
      )
      .handle("removeVote", ({payload}) =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession
          return yield* vote.remove(userId, payload.target, payload.targetId)
        }).pipe(Effect.catchTags(voteErrors))
      )
  })
)
