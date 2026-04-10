import {Effect} from "effect"
import {HttpApiBuilder, HttpApiError} from "effect/unstable/httpapi"

import {Guard} from "../../../services/guard"
import {Section} from "../../../services/section"
import {Api} from "../../interfaces"
import {CurrentSession} from "../../interfaces/middlewares/auth"
import {databaseErrors, sectionErrors} from "../errors"
import {mapSection} from "./helpers"

export const SectionGroup = HttpApiBuilder.group(Api, "Section", handlers =>
  Effect.gen(function* () {
    const section = yield* Section
    const guard = yield* Guard

    return handlers
      .handle("listSections", () =>
        section.list().pipe(
          Effect.map(sections => sections.map(mapSection)),
          Effect.catchTags(databaseErrors)
        )
      )
      .handle("getSectionTree", () => section.tree().pipe(Effect.catchTags(databaseErrors)))
      .handle("getSection", ({params}) =>
        section.get(params.id).pipe(Effect.map(mapSection), Effect.catchTags(sectionErrors))
      )
      .handle("createSection", ({payload}) =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession
          yield* guard.requireAdmin(userId)
          return yield* section.create({
            name: payload.name,
            ...(payload.description !== undefined && {description: payload.description}),
            ...(payload.parentId !== undefined && {parentId: payload.parentId}),
            ...(payload.sortOrder !== undefined && {sortOrder: payload.sortOrder}),
            ...(payload.rules !== undefined && {rules: payload.rules}),
          })
        }).pipe(
          Effect.catchTags({
            GuardError: () => Effect.fail(new HttpApiError.Forbidden()),
            ...databaseErrors,
          })
        )
      )
      .handle("updateSection", ({params, payload}) =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession
          yield* guard.requireAdmin(userId)
          yield* section.update(params.id, {
            ...(payload.name !== undefined && {name: payload.name}),
            ...(payload.description !== undefined && {description: payload.description}),
            ...(payload.sortOrder !== undefined && {sortOrder: payload.sortOrder}),
            ...(payload.rules !== undefined && {rules: payload.rules}),
          })
        }).pipe(
          Effect.catchTags({
            GuardError: () => Effect.fail(new HttpApiError.Forbidden()),
            SectionError: () => Effect.fail(new HttpApiError.BadRequest()),
            ...databaseErrors,
          })
        )
      )
      .handle("removeSection", ({params}) =>
        Effect.gen(function* () {
          const {
            user: {id: userId},
          } = yield* CurrentSession
          yield* guard.requireAdmin(userId)
          yield* section.remove(params.id)
        }).pipe(
          Effect.catchTags({
            GuardError: () => Effect.fail(new HttpApiError.Forbidden()),
            SectionError: () => Effect.fail(new HttpApiError.BadRequest()),
            ...databaseErrors,
          })
        )
      )
  })
)
