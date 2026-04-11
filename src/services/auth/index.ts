import {Effect, Layer, Schema, ServiceMap} from "effect"
import {drizzleAdapter} from "@better-auth/drizzle-adapter"
import {betterAuth} from "better-auth/minimal"
import {env} from "cloudflare:workers"

import {makeDrizzle} from "../database"

export type RawAuth = Awaited<ReturnType<typeof makeAuth>>

export type AuthEffect = <T>(fn: (auth: RawAuth) => Promise<T>) => Effect.Effect<T, AuthError>

export class Auth extends ServiceMap.Service<Auth, AuthEffect>()("eforum/Auth") {
  public static readonly layer = Layer.effect(
    Auth,
    Effect.gen(function* () {
      const auth = yield* Effect.promise(() => makeAuth())

      return Auth.of(fn =>
        Effect.tryPromise(() => fn(auth)).pipe(
          Effect.mapError(e => new AuthError({message: e.message, cause: e.cause}))
        )
      )
    })
  )
}

export const makeAuth = () => {
  const e = env as unknown as Record<string, string | undefined>
  const secret = String(e.BETTER_AUTH_SECRET ?? "")
  if (secret.length < 16) {
    throw new Error("BETTER_AUTH_SECRET must be set and at least 16 characters")
  }

  const baseURL = e.BETTER_AUTH_URL
  if (!baseURL) {
    throw new Error("BETTER_AUTH_URL must be set")
  }

  const githubClientId = e.GITHUB_CLIENT_ID
  const githubClientSecret = e.GITHUB_CLIENT_SECRET
  const hasGithub = Boolean(githubClientId && githubClientSecret)
  if (githubClientId && !githubClientSecret) {
    console.warn(
      "GITHUB_CLIENT_ID is set but GITHUB_CLIENT_SECRET is missing — GitHub OAuth disabled"
    )
  }

  return makeDrizzle().then(drizzle =>
    betterAuth({
      baseURL,
      basePath: "/auth",
      emailAndPassword: {enabled: true},
      ...(hasGithub && {
        socialProviders: {github: {clientId: githubClientId!, clientSecret: githubClientSecret!}},
      }),
      database: drizzleAdapter(drizzle, {
        provider: "sqlite",
        camelCase: false,
        transaction: false,
        usePlural: true,
      }),
    })
  )
}

export class AuthError extends Schema.TaggedErrorClass<AuthError>()("AuthError", {
  message: Schema.String,
  cause: Schema.Unknown,
}) {}
