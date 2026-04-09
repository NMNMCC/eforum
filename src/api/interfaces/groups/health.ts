import {Schema} from "effect"
import {HttpApiEndpoint, HttpApiGroup} from "effect/unstable/httpapi"

export const HealthGroup = HttpApiGroup.make("Health").add(
  HttpApiEndpoint.get("health", "/health", {success: Schema.Void})
)
