import {Clock, Effect} from "effect"

/** Current time as epoch seconds (integer). */
export const epochSeconds = Clock.currentTimeMillis.pipe(Effect.map(ms => Math.floor(ms / 1000)))

/** Strip `undefined` values from an object — useful for conditional `.set()` in updates. */
export const pickDefined = <T extends Record<string, unknown>>(
  obj: T
): {[K in keyof T as T[K] extends undefined ? never : K]: Exclude<T[K], undefined>} => {
  const result: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) result[k] = v
  }
  return result as any
}
