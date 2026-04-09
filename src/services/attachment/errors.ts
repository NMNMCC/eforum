import {Schema} from "effect"

export class AttachmentError extends Schema.TaggedErrorClass<AttachmentError>()("AttachmentError", {
  reason: Schema.Literals(["not_found", "forbidden", "too_large"]),
  message: Schema.String,
}) {}
