import {Schema} from "effect"

export class ProfileError extends Schema.TaggedErrorClass<ProfileError>()("ProfileError", {
  reason: Schema.Literals(["not_found"]),
  message: Schema.String,
}) {}
