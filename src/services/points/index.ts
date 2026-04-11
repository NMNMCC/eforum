import {Array, Data, Effect, Layer, Option, Schema, ServiceMap} from "effect"
import {and, desc, eq, lt, sql} from "drizzle-orm"

import type {PointAction} from "../../enums"
import {Database, DatabaseError, schema} from "../database"
import {paginate} from "../database/helpers"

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
            const current = Array.head(rows).pipe(
              Option.map(r => r.totalPoints),
              Option.getOrElse(() => 0)
            )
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
          db(d => d.query.user_points.findFirst({where: {user_id: userId}})).pipe(
            Effect.map(row =>
              row
                ? new PointBalance({
                    userId: row.user_id,
                    totalPoints: row.total_points,
                    level: row.level,
                  })
                : new PointBalance({userId, totalPoints: 0, level: 1})
            )
          ),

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
                .where(and(...conditions))
                .orderBy(desc(schema.point_transactions.created_at))
                .limit(limit + 1)
            )

            return paginate(
              rows.map(r => new PointTransaction(r)),
              limit,
              r => String(r.createdAt)
            )
          }),

        awardBadge: (userId, badgeId) =>
          Effect.gen(function* () {
            const badge = yield* db(d =>
              d.query.badges.findFirst({where: {id: badgeId}, columns: {id: true}})
            )
            if (!badge)
              return yield* new PointsError({reason: "badge_not_found", message: "Badge not found"})
            const existing = yield* db(d =>
              d.query.user_badges.findFirst({where: {user_id: userId, badge_id: badgeId}})
            )
            if (existing) {
              return yield* new PointsError({
                reason: "already_awarded",
                message: "Badge already awarded to this user",
              })
            }
            yield* db(d =>
              d.insert(schema.user_badges).values({user_id: userId, badge_id: badgeId})
            )
          }),

        listBadges: userId =>
          db(d =>
            d.query.user_badges.findMany({where: {user_id: userId}, with: {badge: true}})
          ).pipe(
            Effect.map(rows =>
              rows.map(
                r =>
                  new BadgeInfo({
                    id: r.badge!.id,
                    name: r.badge!.name,
                    description: r.badge!.description,
                    icon: r.badge!.icon,
                    awardedAt: r.awarded_at,
                  })
              )
            )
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
          ).pipe(Effect.map(rows => rows.map(r => new BadgeInfo(r)))),
      })
    })
  )
}

export class PointBalance extends Data.Class<{
  readonly userId: string
  readonly totalPoints: number
  readonly level: number
}> {}

export class PointTransaction extends Data.Class<{
  readonly id: string
  readonly action: PointAction
  readonly points: number
  readonly referenceId: string | null
  readonly createdAt: number
}> {}

export class BadgeInfo extends Data.Class<{
  readonly id: string
  readonly name: string
  readonly description: string | null
  readonly icon: string | null
  readonly awardedAt?: number
}> {}

const computeLevel = (totalPoints: number) => Math.floor(Math.sqrt(totalPoints / 100)) + 1

export class PointsError extends Schema.TaggedErrorClass<PointsError>()("PointsError", {
  reason: Schema.Literals(["insufficient", "badge_not_found", "already_awarded"]),
  message: Schema.String,
}) {}
