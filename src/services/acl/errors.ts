import {Schema} from "effect"

export class AclError extends Schema.TaggedErrorClass<AclError>()("AclError", {
  reason: Schema.Literals([
    "forbidden",
    "not_found",
    "duplicate",
    "invalid_permission",
    "system_protected",
  ]),
  message: Schema.String,
}) {}
