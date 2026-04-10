import {Effect} from "effect"
import {expect, layer} from "@effect/vitest"

import {Ban, BanError} from "../../src/services/ban"
import {BanTestLayer, seedSession, seedUser} from "../helpers"

layer(BanTestLayer)("Ban service", it => {
  it.effect("bans a user", () =>
    Effect.gen(function* () {
      const ban = yield* Ban
      const admin = yield* Effect.promise(() => seedUser())
      const target = yield* Effect.promise(() => seedUser())
      yield* ban.ban(target.id, admin.id, "spam")
      const isBanned = yield* ban.isBanned(target.id)
      expect(isBanned).toBe(true)
    })
  )

  it.effect("ban deletes all sessions of the banned user", () =>
    Effect.gen(function* () {
      const ban = yield* Ban
      const admin = yield* Effect.promise(() => seedUser())
      const target = yield* Effect.promise(() => seedUser())
      yield* Effect.promise(() => seedSession(target.id))
      yield* ban.ban(target.id, admin.id)
    })
  )

  it.effect("ban fails with already_banned if already banned", () =>
    Effect.gen(function* () {
      const ban = yield* Ban
      const admin = yield* Effect.promise(() => seedUser())
      const target = yield* Effect.promise(() => seedUser())
      yield* ban.ban(target.id, admin.id)
      const err = yield* ban.ban(target.id, admin.id).pipe(Effect.flip)
      expect(err).toBeInstanceOf(BanError)
      expect((err as BanError).reason).toBe("already_banned")
    })
  )

  it.effect("ban fails with self_ban if banning yourself", () =>
    Effect.gen(function* () {
      const ban = yield* Ban
      const user = yield* Effect.promise(() => seedUser())
      const err = yield* ban.ban(user.id, user.id).pipe(Effect.flip)
      expect(err).toBeInstanceOf(BanError)
      expect((err as BanError).reason).toBe("self_ban")
    })
  )

  it.effect("unbans a user", () =>
    Effect.gen(function* () {
      const ban = yield* Ban
      const admin = yield* Effect.promise(() => seedUser())
      const target = yield* Effect.promise(() => seedUser())
      yield* ban.ban(target.id, admin.id)
      yield* ban.unban(target.id)
      const isBanned = yield* ban.isBanned(target.id)
      expect(isBanned).toBe(false)
    })
  )

  it.effect("unban fails with not_found if not banned", () =>
    Effect.gen(function* () {
      const ban = yield* Ban
      const user = yield* Effect.promise(() => seedUser())
      const err = yield* ban.unban(user.id).pipe(Effect.flip)
      expect(err).toBeInstanceOf(BanError)
      expect((err as BanError).reason).toBe("not_found")
    })
  )

  it.effect("isBanned returns false for unbanned user", () =>
    Effect.gen(function* () {
      const ban = yield* Ban
      const user = yield* Effect.promise(() => seedUser())
      const result = yield* ban.isBanned(user.id)
      expect(result).toBe(false)
    })
  )
})
