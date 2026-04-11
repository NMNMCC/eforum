import {Array, Data, Effect, Layer, Option, Result, Schema, ServiceMap} from "effect"
import {eq} from "drizzle-orm"

import type {ModerationAction, ReportStatus, ReportTarget} from "../../enums"
import {epochSeconds} from "../_"
import {Database, DatabaseError, schema} from "../database"
import {authorName, paginate} from "../database/helpers"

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
            return {id: Array.head(rows).pipe(Option.getOrThrow).id}
          }),

        listReports: opts =>
          Effect.gen(function* () {
            const limit = opts?.limit ?? 20
            const rows = yield* db(d =>
              d.query.reports.findMany({
                where: {
                  ...(opts?.status ? {status: opts.status as any} : {}),
                  ...(opts?.cursor ? {createdAt: {lt: new Date(Number(opts.cursor))}} : {}),
                },
                with: {reporter: {with: {profile: true}}},
                orderBy: {createdAt: "desc"},
                limit: limit + 1,
              })
            )

            const {data, cursor} = paginate(rows, limit, r => String(r.createdAt.getTime()))

            return {
              data: data.map(
                r =>
                  new ReportInfo({
                    id: r.id,
                    reporterId: r.reporter_id,
                    reporterName: authorName(r.reporter!),
                    target: r.target,
                    targetId: r.target_id,
                    reason: r.reason,
                    status: r.status,
                    resolvedBy: r.resolved_by,
                    resolvedAt: r.resolved_at,
                    createdAt: r.createdAt.getTime(),
                  })
              ),
              cursor,
            }
          }),

        resolveReport: (moderatorId, reportId, action) =>
          Effect.gen(function* () {
            const report = yield* db(d =>
              d.query.reports.findFirst({where: {id: reportId}, columns: {id: true, status: true}})
            )
            if (!report) {
              return yield* new ModerationError({reason: "not_found", message: "Report not found"})
            }
            if (report.status !== "pending") {
              return yield* new ModerationError({
                reason: "already_resolved",
                message: "Report already resolved",
              })
            }
            const now = yield* epochSeconds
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
            const matches = Array.filterMap(words, w =>
              lower.includes(w.word.toLowerCase()) ? Result.succeed(w.word) : Result.failVoid
            )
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

export class ReportInfo extends Data.Class<{
  readonly id: string
  readonly reporterId: string
  readonly reporterName: string
  readonly target: ReportTarget
  readonly targetId: string
  readonly reason: string
  readonly status: ReportStatus
  readonly resolvedBy: string | null
  readonly resolvedAt: number | null
  readonly createdAt: number
}> {}

export class ModerationLogInfo extends Data.Class<{
  readonly id: string
  readonly actorId: string
  readonly action: ModerationAction
  readonly target: string
  readonly targetId: string
  readonly reason: string | null
  readonly createdAt: number
}> {}

export class ModerationError extends Schema.TaggedErrorClass<ModerationError>()("ModerationError", {
  reason: Schema.Literals(["not_found", "already_resolved"]),
  message: Schema.String,
}) {}
