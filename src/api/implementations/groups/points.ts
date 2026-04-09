import {Effect} from "effect"
import {HttpApiBuilder} from "effect/unstable/httpapi"

import {Points} from "../../../services/points"
import {Api} from "../../interfaces"
import {CurrentSession} from "../../interfaces/middlewares/auth"
import {databaseErrors} from "../errors"

export const PointsGroup = HttpApiBuilder.group(Api, "Points", handlers =>
  Effect.gen(function* () {
    const points = yield* Points

    return handlers
      .handle("getBalance", () =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession
          const balance = yield* points.getBalance(userId)
          return {totalPoints: balance.totalPoints, level: balance.level}
        }).pipe(Effect.catchTags(databaseErrors))
      )
      .handle("getTransactions", ({query}) =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession
          const result = yield* points.listTransactions(userId, {
            ...(query.cursor !== undefined && {cursor: query.cursor}),
            ...(query.limit !== undefined && {limit: query.limit}),
          })
          return {
            data: result.data.map(t => ({
              id: t.id,
              action: t.action,
              points: t.points,
              description: t.referenceId,
              createdAt: t.createdAt,
            })),
            cursor: result.cursor,
          }
        }).pipe(Effect.catchTags(databaseErrors))
      )
      .handle("getMyBadges", () =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession
          const badges = yield* points.listBadges(userId)
          return badges.map(b => ({
            id: b.id,
            name: b.name,
            description: b.description ?? "",
            iconUrl: b.icon,
            earnedAt: b.awardedAt ?? 0,
          }))
        }).pipe(Effect.catchTags(databaseErrors))
      )
  })
)
