import {Effect, Layer, Schema, ServiceMap} from "effect"

import {makeAuth} from "./make"

export class AuthError extends Schema.TaggedErrorClass<AuthError>()("AuthError", {
  message: Schema.String,
  cause: Schema.Unknown,
}) {}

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
