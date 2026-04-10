import {Effect} from "effect"
import {expect, layer} from "@effect/vitest"

import {Acl, AclError} from "../../src/services/acl"
import {ACL_ALLOW, ACL_NEVER} from "../../src/services/acl/permissions"
import {
  AclTestLayer,
  seedAclEntry,
  seedAclRole,
  seedGroup,
  seedGroupMember,
  seedSection,
  seedUser,
} from "../helpers"

layer(AclTestLayer)("Acl service", it => {
  // ── Direct permission checks ──

  it.effect("check returns true for direct ALLOW permission", () =>
    Effect.gen(function* () {
      const acl = yield* Acl
      const user = yield* Effect.promise(() => seedUser())
      yield* Effect.promise(() =>
        seedAclEntry({
          subjectType: "user",
          subjectId: user.id,
          permission: "a_board",
          setting: ACL_ALLOW,
        })
      )
      const result = yield* acl.check(user.id, "a_board")
      expect(result).toBe(true)
    })
  )

  it.effect("check returns false for user with no permissions", () =>
    Effect.gen(function* () {
      const acl = yield* Acl
      const user = yield* Effect.promise(() => seedUser())
      const result = yield* acl.check(user.id, "a_board")
      expect(result).toBe(false)
    })
  )

  it.effect("check returns true for section-scoped permission", () =>
    Effect.gen(function* () {
      const acl = yield* Acl
      const user = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())
      yield* Effect.promise(() =>
        seedAclEntry({
          subjectType: "user",
          subjectId: user.id,
          permission: "s_post",
          setting: ACL_ALLOW,
          sectionId: section.id,
        })
      )
      const result = yield* acl.check(user.id, "s_post", section.id)
      expect(result).toBe(true)
    })
  )

  it.effect("section-scoped permission not granted in other sections", () =>
    Effect.gen(function* () {
      const acl = yield* Acl
      const user = yield* Effect.promise(() => seedUser())
      const s1 = yield* Effect.promise(() => seedSection())
      const s2 = yield* Effect.promise(() => seedSection())
      yield* Effect.promise(() =>
        seedAclEntry({
          subjectType: "user",
          subjectId: user.id,
          permission: "s_post",
          setting: ACL_ALLOW,
          sectionId: s1.id,
        })
      )
      expect(yield* acl.check(user.id, "s_post", s1.id)).toBe(true)
      expect(yield* acl.check(user.id, "s_post", s2.id)).toBe(false)
    })
  )

  // ── NEVER override ──

  it.effect("user NEVER overrides group ALLOW", () =>
    Effect.gen(function* () {
      const acl = yield* Acl
      const user = yield* Effect.promise(() => seedUser())
      const group = yield* Effect.promise(() => seedGroup("test-group"))
      yield* Effect.promise(() => seedGroupMember(group.id, user.id))

      // Group grants ALLOW
      yield* Effect.promise(() =>
        seedAclEntry({
          subjectType: "group",
          subjectId: group.id,
          permission: "a_board",
          setting: ACL_ALLOW,
        })
      )
      // User sets NEVER
      yield* Effect.promise(() =>
        seedAclEntry({
          subjectType: "user",
          subjectId: user.id,
          permission: "a_board",
          setting: ACL_NEVER,
        })
      )

      const result = yield* acl.check(user.id, "a_board")
      expect(result).toBe(false)
    })
  )

  // ── Role-based permissions ──

  it.effect("role assignment grants permissions from the role", () =>
    Effect.gen(function* () {
      const acl = yield* Acl
      const user = yield* Effect.promise(() => seedUser())
      const role = yield* Effect.promise(() =>
        seedAclRole("test-admin", "a_", ["a_board", "a_section", "a_user"])
      )
      yield* Effect.promise(() =>
        seedAclEntry({subjectType: "user", subjectId: user.id, roleId: role.id})
      )

      expect(yield* acl.check(user.id, "a_board")).toBe(true)
      expect(yield* acl.check(user.id, "a_section")).toBe(true)
      expect(yield* acl.check(user.id, "a_user")).toBe(true)
      expect(yield* acl.check(user.id, "a_ban")).toBe(false) // not in role
    })
  )

  // ── Group-based permissions ──

  it.effect("group permission applies to group members", () =>
    Effect.gen(function* () {
      const acl = yield* Acl
      const user = yield* Effect.promise(() => seedUser())
      const group = yield* Effect.promise(() => seedGroup("mods"))
      yield* Effect.promise(() => seedGroupMember(group.id, user.id))
      yield* Effect.promise(() =>
        seedAclEntry({
          subjectType: "group",
          subjectId: group.id,
          permission: "m_edit",
          setting: ACL_ALLOW,
        })
      )

      const result = yield* acl.check(user.id, "m_edit")
      expect(result).toBe(true)
    })
  )

  it.effect("group role applies to all group members", () =>
    Effect.gen(function* () {
      const acl = yield* Acl
      const u1 = yield* Effect.promise(() => seedUser())
      const u2 = yield* Effect.promise(() => seedUser())
      const group = yield* Effect.promise(() => seedGroup("admins"))
      const role = yield* Effect.promise(() =>
        seedAclRole("full-admin", "a_", ["a_board", "a_ban"])
      )

      yield* Effect.promise(() => seedGroupMember(group.id, u1.id))
      yield* Effect.promise(() => seedGroupMember(group.id, u2.id))
      yield* Effect.promise(() =>
        seedAclEntry({subjectType: "group", subjectId: group.id, roleId: role.id})
      )

      expect(yield* acl.check(u1.id, "a_board")).toBe(true)
      expect(yield* acl.check(u2.id, "a_ban")).toBe(true)
    })
  )

  // ── Global + Local combination ──

  it.effect("global ALLOW grants permission in any section", () =>
    Effect.gen(function* () {
      const acl = yield* Acl
      const user = yield* Effect.promise(() => seedUser())
      const section = yield* Effect.promise(() => seedSection())

      // Grant m_edit globally (scope: "both")
      yield* Effect.promise(() =>
        seedAclEntry({
          subjectType: "user",
          subjectId: user.id,
          permission: "m_edit",
          setting: ACL_ALLOW,
        })
      )

      expect(yield* acl.check(user.id, "m_edit", section.id)).toBe(true)
    })
  )

  // ── require / requireAny ──

  it.effect("require fails with AclError when permission missing", () =>
    Effect.gen(function* () {
      const acl = yield* Acl
      const user = yield* Effect.promise(() => seedUser())
      const err = yield* acl.require(user.id, "a_board").pipe(Effect.flip)
      expect(err).toBeInstanceOf(AclError)
      expect((err as AclError).reason).toBe("forbidden")
    })
  )

  it.effect("requireAny succeeds when at least one permission is granted", () =>
    Effect.gen(function* () {
      const acl = yield* Acl
      const user = yield* Effect.promise(() => seedUser())
      yield* Effect.promise(() =>
        seedAclEntry({
          subjectType: "user",
          subjectId: user.id,
          permission: "m_edit",
          setting: ACL_ALLOW,
        })
      )
      yield* acl.requireAny(user.id, ["a_board", "m_edit"])
    })
  )

  // ── grant / revoke ──

  it.effect("grant and revoke direct permission", () =>
    Effect.gen(function* () {
      const acl = yield* Acl
      const user = yield* Effect.promise(() => seedUser())

      yield* acl.grant("user", user.id, "u_profile", ACL_ALLOW)
      expect(yield* acl.check(user.id, "u_profile")).toBe(true)

      yield* acl.revoke("user", user.id, "u_profile")
      // Need to invalidate cache
      yield* acl.invalidateUser(user.id)
      expect(yield* acl.check(user.id, "u_profile")).toBe(false)
    })
  )

  // ── assignRole / revokeRole ──

  it.effect("assignRole and revokeRole", () =>
    Effect.gen(function* () {
      const acl = yield* Acl
      const user = yield* Effect.promise(() => seedUser())
      const role = yield* Effect.promise(() => seedAclRole("temp-role", "u_", ["u_search"]))

      yield* acl.assignRole("user", user.id, role.id)
      expect(yield* acl.check(user.id, "u_search")).toBe(true)

      yield* acl.revokeRole("user", user.id, role.id)
      yield* acl.invalidateUser(user.id)
      expect(yield* acl.check(user.id, "u_search")).toBe(false)
    })
  )

  it.effect("duplicate role assignment fails", () =>
    Effect.gen(function* () {
      const acl = yield* Acl
      const user = yield* Effect.promise(() => seedUser())
      const role = yield* Effect.promise(() => seedAclRole("dup-role", "u_", ["u_profile"]))

      yield* acl.assignRole("user", user.id, role.id)
      const err = yield* acl.assignRole("user", user.id, role.id).pipe(Effect.flip)
      expect(err).toBeInstanceOf(AclError)
      expect((err as AclError).reason).toBe("duplicate")
    })
  )
})
