import {Effect, Layer, ServiceMap} from "effect"

import {DatabaseError} from "../database"
import {Role} from "../role"
import {GuardError} from "./errors"

export {GuardError} from "./errors"

interface GuardShape {
  readonly requireAdmin: (userId: string) => Effect.Effect<void, GuardError | DatabaseError>
  readonly requireAdminOrMod: (
    userId: string,
    sectionId: string
  ) => Effect.Effect<void, GuardError | DatabaseError>
  readonly authorizeContent: (
    userId: string,
    resource: "post" | "comment",
    action: "update" | "remove",
    ownerId: string,
    sectionId: string
  ) => Effect.Effect<{isPrivileged: boolean}, GuardError | DatabaseError>
  readonly requireModerationAction: (
    userId: string,
    action: "pin" | "lock" | "unlock" | "unpin",
    sectionId: string
  ) => Effect.Effect<void, GuardError | DatabaseError>
}

export class Guard extends ServiceMap.Service<Guard, GuardShape>()("eforum/Guard") {
  public static readonly layer = Layer.effect(
    Guard,
    Effect.gen(function* () {
      const role = yield* Role

      return Guard.of({
        requireAdmin: userId =>
          Effect.gen(function* () {
            const isAdmin = yield* role.check(userId, "admin")
            if (!isAdmin) {
              return yield* new GuardError({reason: "forbidden", message: "Admin access required"})
            }
          }),

        requireAdminOrMod: (userId, sectionId) =>
          Effect.gen(function* () {
            const allowed = yield* role.isAdminOrMod(userId, sectionId)
            if (!allowed) {
              return yield* new GuardError({
                reason: "forbidden",
                message: "Admin or moderator access required",
              })
            }
          }),

        authorizeContent: (userId, _resource, _action, ownerId, sectionId) =>
          Effect.gen(function* () {
            if (userId === ownerId) return {isPrivileged: false}
            const allowed = yield* role.isAdminOrMod(userId, sectionId)
            if (!allowed) {
              return yield* new GuardError({
                reason: "forbidden",
                message: "Not authorized to modify this content",
              })
            }
            return {isPrivileged: true}
          }),

        requireModerationAction: (userId, _action, sectionId) =>
          Effect.gen(function* () {
            const allowed = yield* role.isAdminOrMod(userId, sectionId)
            if (!allowed) {
              return yield* new GuardError({
                reason: "forbidden",
                message: "Moderation privileges required",
              })
            }
          }),
      })
    })
  )
}
