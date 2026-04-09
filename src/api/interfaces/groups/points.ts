import {Schema} from "effect"
import {HttpApiEndpoint, HttpApiGroup} from "effect/unstable/httpapi"

import {PointAction} from "../../../enums"
import {AuthMiddleware} from "../middlewares/auth"

const TransactionResponse = Schema.Struct({
  id: Schema.String,
  action: PointAction,
  points: Schema.Number,
  description: Schema.NullOr(Schema.String),
  createdAt: Schema.Number,
})

const BadgeResponse = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  description: Schema.String,
  iconUrl: Schema.NullOr(Schema.String),
  earnedAt: Schema.Number,
})

export const PointsGroup = HttpApiGroup.make("Points")
  .add(
    HttpApiEndpoint.get("getBalance", "/balance", {
      success: Schema.Struct({totalPoints: Schema.Number, level: Schema.Number}),
    })
  )
  .add(
    HttpApiEndpoint.get("getTransactions", "/transactions", {
      query: Schema.Struct({
        cursor: Schema.optional(Schema.String),
        limit: Schema.optional(Schema.NumberFromString),
      }),
      success: Schema.Struct({
        data: Schema.Array(TransactionResponse),
        cursor: Schema.NullOr(Schema.String),
      }),
    })
  )
  .add(HttpApiEndpoint.get("getMyBadges", "/badges", {success: Schema.Array(BadgeResponse)}))
  .prefix("/api/points")
  .middleware(AuthMiddleware)
