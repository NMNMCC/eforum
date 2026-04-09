import {Schema} from "effect"

export class PostError extends Schema.TaggedErrorClass<PostError>()("PostError", {
  reason: Schema.Literals(["not_found", "forbidden", "locked", "limit_reached"]),
  message: Schema.String,
}) {}
