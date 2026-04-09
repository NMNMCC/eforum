import {Schema} from "effect"

export class ModerationError extends Schema.TaggedErrorClass<ModerationError>()("ModerationError", {
  reason: Schema.Literals(["not_found", "already_resolved"]),
  message: Schema.String,
}) {}
