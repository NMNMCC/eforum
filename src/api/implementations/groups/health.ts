import {Effect} from "effect"
import {HttpApiBuilder} from "effect/unstable/httpapi"

import {Api} from "../../interfaces"

export const HealthGroup = HttpApiBuilder.group(Api, "Health", handlers =>
  handlers.handle("health", () => Effect.void)
)
