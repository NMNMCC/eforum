import {Effect, Layer, ServiceMap} from "effect"
import {and, desc, eq, gte, lte, sql} from "drizzle-orm"

import {Database, DatabaseError, schema} from "../database"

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
            const conditions = []
            if (opts.actorId) conditions.push(eq(schema.audit_logs.actor_id, opts.actorId))
            if (opts.action) conditions.push(eq(schema.audit_logs.action, opts.action))
            if (opts.from) conditions.push(gte(schema.audit_logs.created_at, opts.from))
            if (opts.to) conditions.push(lte(schema.audit_logs.created_at, opts.to))
            if (opts.cursor) conditions.push(lte(schema.audit_logs.id, opts.cursor))

            const where = conditions.length > 0 ? and(...conditions) : undefined

            return yield* db(drizzle =>
              drizzle
                .select({
                  id: schema.audit_logs.id,
                  actorId: schema.audit_logs.actor_id,
                  actorName: sql<string>`coalesce(${schema.user_profiles.display_name}, ${schema.users.name})`,
                  action: schema.audit_logs.action,
                  resourceType: schema.audit_logs.resource_type,
                  resourceId: schema.audit_logs.resource_id,
                  metadata: schema.audit_logs.metadata,
                  createdAt: schema.audit_logs.created_at,
                })
                .from(schema.audit_logs)
                .innerJoin(schema.users, eq(schema.audit_logs.actor_id, schema.users.id))
                .leftJoin(
                  schema.user_profiles,
                  eq(schema.audit_logs.actor_id, schema.user_profiles.user_id)
                )
                .where(where)
                .orderBy(desc(schema.audit_logs.created_at))
                .limit(opts.limit ?? 50)
            )
          }),
      })
    })
  )
}
