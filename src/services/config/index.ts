import {Array, Effect, Layer, Option, ServiceMap} from "effect"
import {eq} from "drizzle-orm"

import {Database, DatabaseError, schema} from "../database"

interface SiteConfigShape {
  readonly get: (key: string) => Effect.Effect<string | null, DatabaseError>
  readonly set: (key: string, value: string) => Effect.Effect<void, DatabaseError>
  readonly getAll: () => Effect.Effect<Array<{key: string; value: string}>, DatabaseError>
}

export class SiteConfig extends ServiceMap.Service<SiteConfig, SiteConfigShape>()(
  "eforum/SiteConfig"
) {
  public static readonly layer = Layer.effect(
    SiteConfig,
    Effect.gen(function* () {
      const db = yield* Database

      return SiteConfig.of({
        get: key =>
          db(drizzle =>
            drizzle
              .select({value: schema.site_config.value})
              .from(schema.site_config)
              .where(eq(schema.site_config.key, key))
              .limit(1)
          ).pipe(
            Effect.map(rows =>
              Array.head(rows).pipe(
                Option.map(r => r.value),
                Option.getOrNull
              )
            )
          ),

        set: (key, value) =>
          db(drizzle =>
            drizzle
              .insert(schema.site_config)
              .values({key, value})
              .onConflictDoUpdate({target: schema.site_config.key, set: {value}})
          ).pipe(Effect.asVoid),

        getAll: () =>
          db(drizzle =>
            drizzle
              .select({key: schema.site_config.key, value: schema.site_config.value})
              .from(schema.site_config)
          ),
      })
    })
  )
}
