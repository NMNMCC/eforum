import {Schema} from "effect"

export class PointsError extends Schema.TaggedErrorClass<PointsError>()("PointsError", {
  reason: Schema.Literals(["insufficient", "badge_not_found", "already_awarded"]),
  message: Schema.String,
}) {}
