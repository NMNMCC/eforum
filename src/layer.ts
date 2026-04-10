import {Config, ConfigProvider, Effect, Layer} from "effect"
import {
  FetchHttpClient,
  HttpMiddleware,
  HttpRouter,
  HttpServer,
  HttpServerResponse,
} from "effect/unstable/http"
import {env} from "cloudflare:workers"

import {Api} from "./api/implementations"
import {Acl} from "./services/acl"
import {AclGroup} from "./services/acl/group"
import {AclRole} from "./services/acl/role"
import {Attachment} from "./services/attachment"
import {Audit} from "./services/audit"
import {Auth} from "./services/auth"
import {Ban} from "./services/ban"
import {Cache} from "./services/cache"
import {Comment} from "./services/comment"
import {SiteConfig} from "./services/config"
import {Database} from "./services/database"
import {Guard} from "./services/guard"
import {Moderation} from "./services/moderation"
import {Notification} from "./services/notification"
import {Points} from "./services/points"
import {Post} from "./services/post"
import {Profile} from "./services/profile"
import {RateLimit} from "./services/ratelimit"
import {Search} from "./services/search"
import {Section} from "./services/section"
import {Stats} from "./services/stats"
import {Tag} from "./services/tag"
import {Vote} from "./services/vote"

/*
 * Layer composition — dependency graph flows bottom-up:
 *
 *   ConfigLayer        environment variables
 *   InfraLayer         DB, auth, HTTP client, cache
 *   BaseLayer          audit, config, profile, role
 *   ContentLayer       section, tag, post, comment, attachment, vote
 *   SocialLayer        search, notification, moderation, points, stats
 *   ApiLayer           HTTP routers + CORS
 *
 * Each layer only depends on layers below it. AppLayer (HTTP) and
 * ScheduledLayer (cron) compose different subsets of the same stack.
 */
const InfraLayer = Layer.mergeAll(
  Database.layer,
  Auth.layer,
  FetchHttpClient.layer,
  HttpServer.layerServices,
  Cache.layer,
  RateLimit.layer
).pipe(Layer.provide(Cache.layer))

const BaseLayer = Layer.mergeAll(
  Audit.layer,
  SiteConfig.layer,
  Profile.layer,
  Acl.layer,
  AclRole.layer,
  AclGroup.layer,
  Guard.layer,
  Ban.layer
).pipe(Layer.provide(Acl.layer), Layer.provide(Cache.layer), Layer.provide(Database.layer))

const ContentLayer = Layer.mergeAll(
  Section.layer,
  Tag.layer,
  Post.layer,
  Comment.layer,
  Attachment.layer,
  Vote.layer
).pipe(Layer.provide(Database.layer))

const SocialLayer = Layer.mergeAll(
  Search.layer,
  Notification.layer,
  Moderation.layer,
  Points.layer,
  Stats.layer
).pipe(Layer.provide(Database.layer))

const ConfigLayer = ConfigProvider.layer(ConfigProvider.fromUnknown(env))

const SecurityHeadersLayer = HttpRouter.use(router =>
  Effect.succeed(
    router.addGlobalMiddleware(
      HttpMiddleware.make(app =>
        Effect.map(app, response =>
          HttpServerResponse.setHeader(
            HttpServerResponse.setHeader(
              HttpServerResponse.setHeader(response, "X-Content-Type-Options", "nosniff"),
              "X-Frame-Options",
              "DENY"
            ),
            "Referrer-Policy",
            "strict-origin-when-cross-origin"
          )
        )
      )
    )
  )
)

const CorsLayer = Layer.unwrap(
  Effect.gen(function* () {
    const origin = yield* Config.string("ORIGIN").pipe(Config.withDefault("http://localhost:3000"))
    const maxAge = yield* Config.int("CORS_MAX_AGE").pipe(Config.withDefault(86400))
    return HttpRouter.use(router =>
      router.addGlobalMiddleware(
        HttpMiddleware.cors({
          allowedOrigins: [origin],
          allowedHeaders: ["Content-Type", "Authorization"],
          credentials: true,
          maxAge: maxAge,
        })
      )
    )
  })
)

const ApiLayer = Layer.mergeAll(Api, CorsLayer, SecurityHeadersLayer)

export const AppLayer = ApiLayer.pipe(
  Layer.provideMerge(SocialLayer),
  Layer.provideMerge(ContentLayer),
  Layer.provideMerge(BaseLayer),
  Layer.provideMerge(InfraLayer),
  Layer.provideMerge(ConfigLayer)
)

// Subset of layers needed by cron triggers (no HTTP routers or API middleware).
export const ScheduledLayer = Stats.layer.pipe(
  Layer.provide(Database.layer),
  Layer.provideMerge(InfraLayer),
  Layer.provideMerge(ConfigLayer)
)
