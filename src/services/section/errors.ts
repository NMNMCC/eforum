import {Schema} from "effect"

export class SectionError extends Schema.TaggedErrorClass<SectionError>()("SectionError", {
  reason: Schema.Literals(["not_found"]),
  message: Schema.String,
}) {}
