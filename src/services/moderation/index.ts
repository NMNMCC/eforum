import {Effect, Layer, ServiceMap} from "effect"
import {and, desc, eq, lt, sql} from "drizzle-orm"

import type {ModerationAction, ReportTarget} from "../../enums"
import {Database, DatabaseError, schema} from "../database"
import {ModerationError} from "./errors"
import type {ReportInfo} from "./types"

export {ModerationError} from "./errors"
export type {ReportInfo} from "./types"

interface ModerationShape {
  readonly report: (
    reporterId: string,
    data: {target: ReportTarget; targetId: string; reason: string}
  ) => Effect.Effect<{id: string}, DatabaseError>
  readonly listReports: (opts?: {
    status?: string
    cursor?: string
    limit?: number
  }) => Effect.Effect<{data: ReportInfo[]; cursor: string | null}, DatabaseError>
  readonly resolveReport: (
    moderatorId: string,
    reportId: string,
    action: "resolved" | "dismissed"
  ) => Effect.Effect<void, ModerationError | DatabaseError>
  readonly checkContent: (
    text: string
  ) => Effect.Effect<{clean: boolean; matches: string[]}, DatabaseError>
  readonly logAction: (
    actorId: string,
    data: {action: ModerationAction; target: string; targetId: string; reason?: string}
  ) => Effect.Effect<void, DatabaseError>
}

export class Moderation extends ServiceMap.Service<Moderation, ModerationShape>()(
  "eforum/Moderation"
) {
  public static readonly layer = Layer.effect(
    Moderation,
    Effect.gen(function* () {
      const db = yield* Database

      return Moderation.of({
        report: (reporterId, data) =>
          Effect.gen(function* () {
            const rows = yield* db(drizzle =>
              drizzle
                .insert(schema.reports)
                .values({
                  reporter_id: reporterId,
                  target: data.target,
                  target_id: data.targetId,
                  reason: data.reason,
                })
                .returning({id: schema.reports.id})
            )
            return {id: rows[0].id}
          }),

        listReports: opts =>
          Effect.gen(function* () {
            const limit = opts?.limit ?? 20
            const conditions: ReturnType<typeof eq>[] = []

            if (opts?.status) {
              conditions.push(eq(schema.reports.status, opts.status as any))
            }
            if (opts?.cursor) {
              conditions.push(lt(schema.reports.createdAt, new Date(Number(opts.cursor))))
            }

            const where = conditions.length > 0 ? and(...conditions) : undefined

            const rows = yield* db(drizzle =>
              drizzle
                .select({
                  id: schema.reports.id,
                  reporterId: schema.reports.reporter_id,
                  reporterName: sql<string>`coalesce(${schema.user_profiles.display_name}, ${schema.users.name})`,
                  target: schema.reports.target,
                  targetId: schema.reports.target_id,
                  reason: schema.reports.reason,
                  status: schema.reports.status,
                  resolvedBy: schema.reports.resolved_by,
                  resolvedAt: schema.reports.resolved_at,
                  createdAt: schema.reports.createdAt,
                })
                .from(schema.reports)
                .innerJoin(schema.users, eq(schema.reports.reporter_id, schema.users.id))
                .leftJoin(
                  schema.user_profiles,
                  eq(schema.reports.reporter_id, schema.user_profiles.user_id)
                )
                .where(where)
                .orderBy(desc(schema.reports.createdAt))
                .limit(limit + 1)
            )

            const hasMore = rows.length > limit
            const data = hasMore ? rows.slice(0, limit) : rows
            const cursor = hasMore ? String(data[data.length - 1].createdAt.getTime()) : null

            return {
              data: data.map(r => ({...r, createdAt: r.createdAt.getTime()})) as ReportInfo[],
              cursor,
            }
          }),

        resolveReport: (moderatorId, reportId, action) =>
          Effect.gen(function* () {
            const rows = yield* db(drizzle =>
              drizzle
                .select({id: schema.reports.id, status: schema.reports.status})
                .from(schema.reports)
                .where(eq(schema.reports.id, reportId))
                .limit(1)
            )
            if (rows.length === 0) {
              return yield* new ModerationError({reason: "not_found", message: "Report not found"})
            }
            if (rows[0].status !== "pending") {
              return yield* new ModerationError({
                reason: "already_resolved",
                message: "Report already resolved",
              })
            }
            const now = Math.floor(Date.now() / 1000)
            yield* db(drizzle =>
              drizzle
                .update(schema.reports)
                .set({status: action, resolved_by: moderatorId, resolved_at: now})
                .where(eq(schema.reports.id, reportId))
            )
          }),

        checkContent: text =>
          Effect.gen(function* () {
            const words = yield* db(drizzle =>
              drizzle.select({word: schema.banned_words.word}).from(schema.banned_words)
            )
            const lower = text.toLowerCase()
            const matches = words.filter(w => lower.includes(w.word.toLowerCase())).map(w => w.word)
            return {clean: matches.length === 0, matches}
          }),

        logAction: (actorId, data) =>
          db(drizzle =>
            drizzle
              .insert(schema.moderation_logs)
              .values({
                actor_id: actorId,
                action: data.action,
                target: data.target,
                target_id: data.targetId,
                reason: data.reason ?? null,
              })
          ).pipe(Effect.asVoid),
      })
    })
  )
}
