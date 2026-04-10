import {Effect, Layer, Schema, ServiceMap} from "effect"
import {env} from "cloudflare:workers"
import {DrizzleD1Database} from "drizzle-orm/d1"

import {relations} from "./relations"
import * as schema from "./schemas"

export {schema, relations}

export type DrizzleSchema = typeof schema
export type DrizzleRelations = typeof relations
export type DrizzleDatabase = DrizzleD1Database<DrizzleSchema, DrizzleRelations>

export type DrizzleDatabaseEffect = <T>(
  fn: (db: DrizzleDatabase) => Promise<T>
) => Effect.Effect<T, DatabaseError>

export class DatabaseError extends Schema.TaggedErrorClass<DatabaseError>()("DatabaseError", {
  message: Schema.String,
  cause: Schema.Unknown,
}) {}

export const makeDrizzle = () =>
  import("drizzle-orm/d1").then(({drizzle}) => drizzle(env.Database, {schema, relations}))

export class Database extends ServiceMap.Service<Database, DrizzleDatabaseEffect>()(
  "eforum/Database"
) {
  public static readonly layer = Layer.effect(
    Database,
    Effect.gen(function* () {
      const client = yield* Effect.promise(() => makeDrizzle())

      return Database.of(fn =>
        Effect.tryPromise(() => fn(client)).pipe(
          Effect.mapError(
            e =>
              new DatabaseError({
                message: e instanceof Error ? e.message : String(e),
                cause: e instanceof Error ? e.cause : e,
              })
          )
        )
      )
    })
  )
}
