import {Schema} from "effect"
import {HttpApiEndpoint, HttpApiGroup} from "effect/unstable/httpapi"

import {VoteTarget, VoteType} from "../../../enums"
import {AuthMiddleware} from "../middlewares/auth"

export const VoteGroup = HttpApiGroup.make("Vote")
  .add(
    HttpApiEndpoint.post("castVote", "/", {
      payload: Schema.Struct({target: VoteTarget, targetId: Schema.String, type: VoteType}),
      success: Schema.Void,
    })
  )
  .add(
    HttpApiEndpoint.delete("removeVote", "/", {
      payload: Schema.Struct({target: VoteTarget, targetId: Schema.String}),
      success: Schema.Void,
    })
  )
  .prefix("/api/votes")
  .middleware(AuthMiddleware)
