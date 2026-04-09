import {Schema} from "effect"

export class RoleError extends Schema.TaggedErrorClass<RoleError>()("RoleError", {
  reason: Schema.Literals(["not_found", "forbidden", "duplicate"]),
  message: Schema.String,
}) {}
