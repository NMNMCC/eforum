import {Schema} from "effect"

export class VoteError extends Schema.TaggedErrorClass<VoteError>()("VoteError", {
  reason: Schema.Literals(["already_voted", "not_found", "self_vote"]),
  message: Schema.String,
}) {}
