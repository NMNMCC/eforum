import {Effect, Layer, ServiceMap} from "effect"
import {desc, eq, lt, sql} from "drizzle-orm"

import type {PointAction} from "../../enums"
import {Database, DatabaseError, schema} from "../database"
import {PointsError} from "./errors"
import type {BadgeInfo, PointBalance, PointTransaction} from "./types"

export {PointsError} from "./errors"
export type {BadgeInfo, PointBalance, PointTransaction} from "./types"

interface PointsShape {
  readonly award: (
    userId: string,
    data: {action: PointAction; points: number; referenceId?: string}
  ) => Effect.Effect<void, DatabaseError>
  readonly deduct: (
    userId: string,
    points: number,
    reason: string
  ) => Effect.Effect<void, PointsError | DatabaseError>
  readonly getBalance: (userId: string) => Effect.Effect<PointBalance, DatabaseError>
  readonly listTransactions: (
    userId: string,
    opts?: {cursor?: string; limit?: number}
  ) => Effect.Effect<{data: PointTransaction[]; cursor: string | null}, DatabaseError>
  readonly awardBadge: (
    userId: string,
    badgeId: string
  ) => Effect.Effect<void, PointsError | DatabaseError>
  readonly listBadges: (userId: string) => Effect.Effect<BadgeInfo[], DatabaseError>
  readonly listAllBadges: () => Effect.Effect<BadgeInfo[], DatabaseError>
}

export class Points extends ServiceMap.Service<Points, PointsShape>()("eforum/Points") {
  public static readonly layer = Layer.effect(
    Points,
    Effect.gen(function* () {
      const db = yield* Database

      const computeLevel = (totalPoints: number) => Math.floor(Math.sqrt(totalPoints / 100)) + 1

      return Points.of({
        award: (userId, data) =>
          Effect.gen(function* () {
            yield* db(drizzle =>
              drizzle
                .insert(schema.point_transactions)
                .values({
                  user_id: userId,
                  action: data.action,
                  points: data.points,
                  reference_id: data.referenceId ?? null,
                })
            )
            yield* db(drizzle =>
              drizzle
                .insert(schema.user_points)
                .values({
                  user_id: userId,
                  total_points: data.points,
                  level: computeLevel(data.points),
                })
                .onConflictDoUpdate({
                  target: schema.user_points.user_id,
                  set: {
                    total_points: sql`${schema.user_points.total_points} + ${data.points}`,
                    level: sql`cast(floor(sqrt((${schema.user_points.total_points} + ${data.points}) / 100.0)) + 1 as integer)`,
                  },
                })
            )
          }),

        deduct: (userId, points, reason) =>
          Effect.gen(function* () {
            const rows = yield* db(drizzle =>
              drizzle
                .select({totalPoints: schema.user_points.total_points})
                .from(schema.user_points)
                .where(eq(schema.user_points.user_id, userId))
                .limit(1)
            )
            const current = rows.length > 0 ? rows[0].totalPoints : 0
            if (current < points) {
              return yield* new PointsError({
                reason: "insufficient",
                message: `Insufficient points: have ${current}, need ${points}`,
              })
            }
            yield* db(drizzle =>
              drizzle
                .insert(schema.point_transactions)
                .values({user_id: userId, action: "penalty", points: -points, reference_id: null})
            )
            const newTotal = current - points
            yield* db(drizzle =>
              drizzle
                .update(schema.user_points)
                .set({total_points: newTotal, level: computeLevel(newTotal)})
                .where(eq(schema.user_points.user_id, userId))
            )
          }),

        getBalance: userId =>
          Effect.gen(function* () {
            const rows = yield* db(drizzle =>
              drizzle
                .select({
                  userId: schema.user_points.user_id,
                  totalPoints: schema.user_points.total_points,
                  level: schema.user_points.level,
                })
                .from(schema.user_points)
                .where(eq(schema.user_points.user_id, userId))
                .limit(1)
            )
            if (rows.length === 0) {
              return {userId, totalPoints: 0, level: 1}
            }
            return rows[0]
          }),

        listTransactions: (userId, opts) =>
          Effect.gen(function* () {
            const limit = opts?.limit ?? 20
            const conditions = [eq(schema.point_transactions.user_id, userId)]

            if (opts?.cursor) {
              conditions.push(lt(schema.point_transactions.created_at, Number(opts.cursor)))
            }

            const rows = yield* db(drizzle =>
              drizzle
                .select({
                  id: schema.point_transactions.id,
                  action: schema.point_transactions.action,
                  points: schema.point_transactions.points,
                  referenceId: schema.point_transactions.reference_id,
                  createdAt: schema.point_transactions.created_at,
                })
                .from(schema.point_transactions)
                .where(sql`${sql.join(conditions, sql` AND `)}`)
                .orderBy(desc(schema.point_transactions.created_at))
                .limit(limit + 1)
            )

            const hasMore = rows.length > limit
            const data = hasMore ? rows.slice(0, limit) : rows
            const cursor = hasMore ? String(data[data.length - 1].createdAt) : null

            return {data: data as PointTransaction[], cursor}
          }),

        awardBadge: (userId, badgeId) =>
          Effect.gen(function* () {
            const badge = yield* db(drizzle =>
              drizzle
                .select({id: schema.badges.id})
                .from(schema.badges)
                .where(eq(schema.badges.id, badgeId))
                .limit(1)
            )
            if (badge.length === 0) {
              return yield* new PointsError({reason: "badge_not_found", message: "Badge not found"})
            }
            const existing = yield* db(drizzle =>
              drizzle
                .select({badgeId: schema.user_badges.badge_id})
                .from(schema.user_badges)
                .where(
                  sql`${schema.user_badges.user_id} = ${userId} AND ${schema.user_badges.badge_id} = ${badgeId}`
                )
                .limit(1)
            )
            if (existing.length > 0) {
              return yield* new PointsError({
                reason: "already_awarded",
                message: "Badge already awarded to this user",
              })
            }
            yield* db(drizzle =>
              drizzle.insert(schema.user_badges).values({user_id: userId, badge_id: badgeId})
            )
          }),

        listBadges: userId =>
          db(drizzle =>
            drizzle
              .select({
                id: schema.badges.id,
                name: schema.badges.name,
                description: schema.badges.description,
                icon: schema.badges.icon,
                awardedAt: schema.user_badges.awarded_at,
              })
              .from(schema.user_badges)
              .innerJoin(schema.badges, eq(schema.badges.id, schema.user_badges.badge_id))
              .where(eq(schema.user_badges.user_id, userId))
          ),

        listAllBadges: () =>
          db(drizzle =>
            drizzle
              .select({
                id: schema.badges.id,
                name: schema.badges.name,
                description: schema.badges.description,
                icon: schema.badges.icon,
              })
              .from(schema.badges)
          ),
      })
    })
  )
}
