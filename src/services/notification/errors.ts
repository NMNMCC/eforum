import {Schema} from "effect"

export class NotificationError extends Schema.TaggedErrorClass<NotificationError>()(
  "NotificationError",
  {reason: Schema.Literals(["not_found"]), message: Schema.String}
) {}
