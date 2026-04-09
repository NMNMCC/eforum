import {Duration, Effect, Layer, Option, ServiceMap} from "effect"

import {Cache} from "../cache"

interface RateLimitEntry {
  count: number
  start: number
}

interface RateLimitShape {
  readonly check: (
    key: string,
    limit: number,
    windowSeconds: number
  ) => Effect.Effect<{allowed: boolean; remaining: number}>
}

export class RateLimit extends ServiceMap.Service<RateLimit, RateLimitShape>()("eforum/RateLimit") {
  public static readonly layer = Layer.effect(
    RateLimit,
    Effect.gen(function* () {
      const cache = yield* Cache

      return RateLimit.of({
        check: (key, limit, windowSeconds) =>
          Effect.gen(function* () {
            const now = Math.floor(Date.now() / 1000)
            const rlKey = `rl:${key}`
            const entry = yield* cache.get<RateLimitEntry>(rlKey)
            const current = Option.getOrElse(entry, () => ({count: 0, start: now}))

            if (now - current.start >= windowSeconds) {
              yield* cache.set(rlKey, {count: 1, start: now}, Duration.seconds(windowSeconds))
              return {allowed: true, remaining: limit - 1}
            }

            const newCount = current.count + 1
            if (newCount > limit) {
              return {allowed: false, remaining: 0}
            }

            yield* cache.set(
              rlKey,
              {count: newCount, start: current.start},
              Duration.seconds(windowSeconds - (now - current.start))
            )
            return {allowed: true, remaining: limit - newCount}
          }),
      })
    })
  )
}
