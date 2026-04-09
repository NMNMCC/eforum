import {Schema} from "effect"

export class GuardError extends Schema.TaggedErrorClass<GuardError>()("GuardError", {
  reason: Schema.Literals(["forbidden"]),
  message: Schema.String,
}) {}
