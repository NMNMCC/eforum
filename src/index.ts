import {Effect} from "effect"
import {HttpRouter} from "effect/unstable/http"

import {AppLayer, ScheduledLayer} from "./layer"
import {Stats} from "./services/stats"

const {handler} = HttpRouter.toWebHandler(AppLayer)

export default {
  fetch: async request => handler(request),
  scheduled: async () => {
    await Effect.runPromise(
      Stats.use(s => s.snapshot()).pipe(Effect.ignore, Effect.provide(ScheduledLayer))
    )
  },
} satisfies ExportedHandler<Env>
