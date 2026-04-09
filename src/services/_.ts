import {Clock, Effect} from "effect"

/** Current time as epoch seconds (integer). */
export const epochSeconds = Clock.currentTimeMillis.pipe(Effect.map(ms => Math.floor(ms / 1000)))
