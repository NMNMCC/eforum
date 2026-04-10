import {Effect} from "effect"
import {expect, layer} from "@effect/vitest"

import {Profile, ProfileError} from "../../src/services/profile"
import {ProfileTestLayer, seedUser} from "../helpers"

layer(ProfileTestLayer)("Profile service", it => {
  it.effect("get returns ProfileError when no profile exists", () =>
    Effect.gen(function* () {
      const profile = yield* Profile
      const user = yield* Effect.promise(() => seedUser())
      const err = yield* profile.get(user.id).pipe(Effect.flip)
      expect(err).toBeInstanceOf(ProfileError)
      expect((err as ProfileError).reason).toBe("not_found")
    })
  )

  it.effect("getOrCreate creates a default profile if none exists", () =>
    Effect.gen(function* () {
      const profile = yield* Profile
      const user = yield* Effect.promise(() => seedUser())
      const result = yield* profile.getOrCreate(user.id)
      expect(result.userId).toBe(user.id)
      expect(result.displayName).toBeNull()
      expect(result.bio).toBeNull()
    })
  )

  it.effect("getOrCreate returns existing profile", () =>
    Effect.gen(function* () {
      const profile = yield* Profile
      const user = yield* Effect.promise(() => seedUser())
      yield* profile.getOrCreate(user.id)
      yield* profile.update(user.id, {displayName: "Test"})
      const result = yield* profile.getOrCreate(user.id)
      expect(result.displayName).toBe("Test")
    })
  )

  it.effect("get returns profile after creation", () =>
    Effect.gen(function* () {
      const profile = yield* Profile
      const user = yield* Effect.promise(() => seedUser())
      yield* profile.getOrCreate(user.id)
      const result = yield* profile.get(user.id)
      expect(result.userId).toBe(user.id)
    })
  )

  it.effect("update modifies profile fields", () =>
    Effect.gen(function* () {
      const profile = yield* Profile
      const user = yield* Effect.promise(() => seedUser())
      yield* profile.getOrCreate(user.id)
      yield* profile.update(user.id, {displayName: "Alice", bio: "Hello world"})
      const result = yield* profile.get(user.id)
      expect(result.displayName).toBe("Alice")
      expect(result.bio).toBe("Hello world")
    })
  )

  it.effect("partial update leaves other fields unchanged", () =>
    Effect.gen(function* () {
      const profile = yield* Profile
      const user = yield* Effect.promise(() => seedUser())
      yield* profile.getOrCreate(user.id)
      yield* profile.update(user.id, {displayName: "Bob", bio: "Bio"})
      yield* profile.update(user.id, {displayName: "Charlie"})
      const result = yield* profile.get(user.id)
      expect(result.displayName).toBe("Charlie")
      expect(result.bio).toBe("Bio")
    })
  )
})
