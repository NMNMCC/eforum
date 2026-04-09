import {Schema} from "effect"

export class CommentError extends Schema.TaggedErrorClass<CommentError>()("CommentError", {
  reason: Schema.Literals(["not_found", "forbidden", "post_locked"]),
  message: Schema.String,
}) {}
