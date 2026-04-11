import {Effect, Layer, Schema, ServiceMap} from "effect"

import {Acl, type Permission} from "../acl"
import {DatabaseError} from "../database"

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
  readonly requirePermission: (
    userId: string,
    permission: Permission,
    sectionId?: string
  ) => Effect.Effect<void, GuardError | DatabaseError>
}

export class Guard extends ServiceMap.Service<Guard, GuardShape>()("eforum/Guard") {
  public static readonly layer = Layer.effect(
    Guard,
    Effect.gen(function* () {
      const acl = yield* Acl

      return Guard.of({
        requireAdmin: userId =>
          acl
            .require(userId, "a_board")
            .pipe(
              Effect.mapError(
                () => new GuardError({reason: "forbidden", message: "Admin access required"})
              )
            ),

        requireAdminOrMod: (userId, sectionId) =>
          acl
            .requireAny(userId, ["a_board", "m_edit"], sectionId)
            .pipe(
              Effect.mapError(
                () =>
                  new GuardError({
                    reason: "forbidden",
                    message: "Admin or moderator access required",
                  })
              )
            ),

        authorizeContent: (userId, _resource, action, ownerId, sectionId) =>
          Effect.gen(function* () {
            if (userId === ownerId) return {isPrivileged: false}
            const canModEdit = yield* acl.check(
              userId,
              action === "remove" ? "m_delete" : "m_edit",
              sectionId
            )
            if (!canModEdit)
              return yield* new GuardError({
                reason: "forbidden",
                message: "Not authorized to modify this content",
              })
            return {isPrivileged: true}
          }),

        requireModerationAction: (userId, action, sectionId) =>
          acl
            .require(userId, modActionMap[action] ?? "m_edit", sectionId)
            .pipe(
              Effect.mapError(
                () =>
                  new GuardError({reason: "forbidden", message: "Moderation privileges required"})
              )
            ),

        requirePermission: (userId, permission, sectionId) =>
          acl
            .require(userId, permission, sectionId)
            .pipe(
              Effect.mapError(
                () =>
                  new GuardError({
                    reason: "forbidden",
                    message: `Missing permission: ${permission}`,
                  })
              )
            ),
      })
    })
  )
}

const modActionMap: Record<string, Permission> = {
  pin: "m_pin",
  unpin: "m_pin",
  lock: "m_lock",
  unlock: "m_lock",
}

export class GuardError extends Schema.TaggedErrorClass<GuardError>()("GuardError", {
  reason: Schema.Literals(["forbidden"]),
  message: Schema.String,
}) {}
