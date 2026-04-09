import {Schema} from "effect"

export class BanError extends Schema.TaggedErrorClass<BanError>()("BanError", {
  reason: Schema.Literals(["not_found", "already_banned", "self_ban"]),
  message: Schema.String,
}) {}
