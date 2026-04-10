import {Effect, Layer, ServiceMap} from "effect"

import {Database, DatabaseError, schema} from "../database"
import {authorName} from "../database/helpers"

export interface AuditEntry {
  id: string
  actorId: string
  actorName: string
  action: string
  resourceType: string
  resourceId: string | null
  metadata: string | null
  createdAt: number
}

interface AuditShape {
  readonly log: (entry: {
    actorId: string
    action: string
    resourceType: string
    resourceId?: string
    metadata?: Record<string, unknown>
  }) => Effect.Effect<void, DatabaseError>
  readonly query: (opts: {
    actorId?: string
    action?: string
    from?: number
    to?: number
    cursor?: string
    limit?: number
  }) => Effect.Effect<AuditEntry[], DatabaseError>
}

export class Audit extends ServiceMap.Service<Audit, AuditShape>()("eforum/Audit") {
  public static readonly layer = Layer.effect(
    Audit,
    Effect.gen(function* () {
      const db = yield* Database

      return Audit.of({
        log: entry =>
          db(drizzle =>
            drizzle
              .insert(schema.audit_logs)
              .values({
                actor_id: entry.actorId,
                action: entry.action,
                resource_type: entry.resourceType,
                resource_id: entry.resourceId ?? null,
                metadata: entry.metadata ? JSON.stringify(entry.metadata) : null,
              })
          ).pipe(Effect.asVoid),

        query: opts =>
          Effect.gen(function* () {
            const rows = yield* db(d =>
              d.query.audit_logs.findMany({
                where: {
                  ...(opts.actorId ? {actor_id: opts.actorId} : {}),
                  ...(opts.action ? {action: opts.action} : {}),
                  ...(opts.from || opts.to
                    ? {
                        created_at: {
                          ...(opts.from ? {gte: opts.from} : {}),
                          ...(opts.to ? {lte: opts.to} : {}),
                        },
                      }
                    : {}),
                  ...(opts.cursor ? {id: {lte: opts.cursor}} : {}),
                },
                with: {actor: {with: {profile: true}}},
                orderBy: {created_at: "desc"},
                limit: opts.limit ?? 50,
              })
            )

            return rows.map(r => ({
              id: r.id,
              actorId: r.actor_id,
              actorName: authorName(r.actor!),
              action: r.action,
              resourceType: r.resource_type,
              resourceId: r.resource_id,
              metadata: r.metadata,
              createdAt: r.created_at,
            }))
          }),
      })
    })
  )
}
