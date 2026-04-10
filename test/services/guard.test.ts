import {Effect} from "effect"
import {expect, layer} from "@effect/vitest"

import {ACL_ALLOW} from "../../src/services/acl/permissions"
import {Guard, GuardError} from "../../src/services/guard"
import {
  GuardTestLayer,
  seedAclEntry,
  seedAdmin,
  seedModerator,
  seedSection,
  seedUser,
} from "../helpers"

layer(GuardTestLayer)("Guard service", it => {
  it.effect("requireAdmin succeeds for admin", () =>
    Effect.gen(function* () {
      const guard = yield* Guard
      const admin = yield* Effect.promise(() => seedAdmin())
      yield* guard.requireAdmin(admin.id)
    })
  )

  it.effect("requireAdmin fails for non-admin", () =>
    Effect.gen(function* () {
      const guard = yield* Guard
      const user = yield* Effect.promise(() => seedUser())
      const err = yield* guard.requireAdmin(user.id).pipe(Effect.flip)
      expect(err).toBeInstanceOf(GuardError)
      expect((err as GuardError).reason).toBe("forbidden")
    })
  )

  it.effect("requireAdminOrMod succeeds for admin", () =>
    Effect.gen(function* () {
      const guard = yield* Guard
      const admin = yield* Effect.promise(() => seedAdmin())
      const section = yield* Effect.promise(() => seedSection())
      yield* guard.requireAdminOrMod(admin.id, section.id)
    })
  )

  it.effect("requireAdminOrMod succeeds for section moderator", () =>
    Effect.gen(function* () {
      const guard = yield* Guard
      const user = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      yield* Effect.promise(() => seedModerator(user.id, section.id))
      yield* guard.requireAdminOrMod(user.id, section.id)
    })
  )

  it.effect("requireAdminOrMod fails for regular user", () =>
    Effect.gen(function* () {
      const guard = yield* Guard
      const user = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      const err = yield* guard.requireAdminOrMod(user.id, section.id).pipe(Effect.flip)
      expect(err).toBeInstanceOf(GuardError)
    })
  )

  it.effect("authorizeContent: owner gets isPrivileged=false", () =>
    Effect.gen(function* () {
      const guard = yield* Guard
      const user = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      // Grant s_edit so owner can edit their content
      yield* Effect.promise(() =>
        seedAclEntry({
          subjectType: "user",
          subjectId: user.id,
          permission: "s_edit",
          setting: ACL_ALLOW,
          sectionId: section.id,
        })
      )
      const result = yield* guard.authorizeContent(user.id, "post", "update", user.id, section.id)
      expect(result.isPrivileged).toBe(false)
    })
  )

  it.effect("authorizeContent: admin gets isPrivileged=true for other's content", () =>
    Effect.gen(function* () {
      const guard = yield* Guard
      const admin = yield* Effect.promise(() => seedAdmin())
      const owner = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      const result = yield* guard.authorizeContent(admin.id, "post", "update", owner.id, section.id)
      expect(result.isPrivileged).toBe(true)
    })
  )

  it.effect("authorizeContent: regular user on other's content gets forbidden", () =>
    Effect.gen(function* () {
      const guard = yield* Guard
      const user = yield* Effect.promise(() => seedUser())
      const owner = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      const err = yield* guard
        .authorizeContent(user.id, "post", "update", owner.id, section.id)
        .pipe(Effect.flip)
      expect(err).toBeInstanceOf(GuardError)
    })
  )

  it.effect("requireModerationAction succeeds for admin", () =>
    Effect.gen(function* () {
      const guard = yield* Guard
      const admin = yield* Effect.promise(() => seedAdmin())
      const section = yield* Effect.promise(() => seedSection())
      yield* guard.requireModerationAction(admin.id, "pin", section.id)
    })
  )

  it.effect("requireModerationAction fails for regular user", () =>
    Effect.gen(function* () {
      const guard = yield* Guard
      const user = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      const err = yield* guard.requireModerationAction(user.id, "pin", section.id).pipe(Effect.flip)
      expect(err).toBeInstanceOf(GuardError)
    })
  )
})
