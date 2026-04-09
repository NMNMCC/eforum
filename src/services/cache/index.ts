import {Duration, Effect, Layer, Option, ServiceMap} from "effect"
import {env} from "cloudflare:workers"

interface CacheShape {
  readonly get: <T>(key: string) => Effect.Effect<Option.Option<T>>
  readonly set: <T>(key: string, value: T, ttl: Duration.Input) => Effect.Effect<void>
  readonly invalidate: (key: string) => Effect.Effect<void>
}

export class Cache extends ServiceMap.Service<Cache, CacheShape>()("eforum/Cache") {
  public static readonly layer = Layer.succeed(
    Cache,
    Cache.of({
      get: <T>(key: string) =>
        Effect.tryPromise(() => env.Cache.get<T>(key, "json")).pipe(
          Effect.map(Option.fromNullishOr),
          Effect.tapError(e => Effect.logError("Cache get failed", {key, error: e})),
          Effect.catch(() => Effect.succeed(Option.none()))
        ),
      set: <T>(key: string, value: T, ttl: Duration.Input) =>
        Effect.tryPromise(() =>
          env.Cache.put(key, JSON.stringify(value), {
            expirationTtl: Duration.fromInputUnsafe(ttl).pipe(Duration.toSeconds),
          })
        ).pipe(
          Effect.tapError(e => Effect.logError("Cache set failed", {key, error: e})),
          Effect.ignore
        ),
      invalidate: (key: string) =>
        Effect.tryPromise(() => env.Cache.delete(key)).pipe(
          Effect.tapError(e => Effect.logError("Cache invalidate failed", {key, error: e})),
          Effect.ignore
        ),
    })
  )
}
