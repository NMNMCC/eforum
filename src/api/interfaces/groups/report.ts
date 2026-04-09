import {Schema} from "effect"
import {HttpApiEndpoint, HttpApiGroup} from "effect/unstable/httpapi"

import {ReportTarget} from "../../../enums"
import {AuthMiddleware} from "../middlewares/auth"

export const ReportGroup = HttpApiGroup.make("Report")
  .add(
    HttpApiEndpoint.post("submitReport", "/", {
      payload: Schema.Struct({
        target: ReportTarget,
        targetId: Schema.String,
        reason: Schema.String.check(Schema.isMinLength(1)).check(Schema.isMaxLength(1000)),
      }),
      success: Schema.Struct({id: Schema.String}),
    })
  )
  .prefix("/api/reports")
  .middleware(AuthMiddleware)
