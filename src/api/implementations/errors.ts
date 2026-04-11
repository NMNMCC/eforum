import {Effect} from "effect"
import {HttpApiError} from "effect/unstable/httpapi"

import type {AttachmentError} from "../../services/attachment"
import type {AclError} from "../../services/acl"
import type {CommentError} from "../../services/comment"
import type {DatabaseError} from "../../services/database"
import type {GuardError} from "../../services/guard"
import type {ModerationError} from "../../services/moderation"
import type {PostError} from "../../services/post"
import type {ProfileError} from "../../services/profile"
import type {SectionError} from "../../services/section"

/** Common error handler for database-only endpoints — moves DB errors to the defect channel. */
export const databaseErrors = {DatabaseError: (_: DatabaseError) => Effect.die(_)} as const

/** Error handler for post endpoints. */
export const postErrors = {
  PostError: (e: PostError) =>
    e.reason === "not_found"
      ? Effect.fail(new HttpApiError.NotFound())
      : e.reason === "forbidden"
        ? Effect.fail(new HttpApiError.Forbidden())
        : Effect.fail(new HttpApiError.BadRequest()),
  DatabaseError: (_: DatabaseError) => Effect.die(_),
} as const

/** Error handler for comment endpoints. */
export const commentErrors = {
  CommentError: (e: CommentError) =>
    e.reason === "not_found"
      ? Effect.fail(new HttpApiError.NotFound())
      : e.reason === "forbidden"
        ? Effect.fail(new HttpApiError.Forbidden())
        : Effect.fail(new HttpApiError.BadRequest()),
  DatabaseError: (_: DatabaseError) => Effect.die(_),
} as const

/** Error handler for section endpoints. */
export const sectionErrors = {
  SectionError: (e: SectionError) =>
    e.reason === "not_found"
      ? Effect.fail(new HttpApiError.NotFound())
      : Effect.fail(new HttpApiError.BadRequest()),
  DatabaseError: (_: DatabaseError) => Effect.die(_),
} as const

/** Error handler for profile endpoints. */
export const profileErrors = {
  ProfileError: (e: ProfileError) =>
    e.reason === "not_found"
      ? Effect.fail(new HttpApiError.NotFound())
      : Effect.fail(new HttpApiError.BadRequest()),
  DatabaseError: (_: DatabaseError) => Effect.die(_),
} as const

/** Error handler for moderation endpoints. */
export const moderationErrors = {
  ModerationError: (e: ModerationError) =>
    e.reason === "not_found"
      ? Effect.fail(new HttpApiError.NotFound())
      : Effect.fail(new HttpApiError.BadRequest()),
  DatabaseError: (_: DatabaseError) => Effect.die(_),
} as const

/** Error handler for ACL endpoints. */
export const aclErrors = {
  AclError: (e: AclError) =>
    e.reason === "forbidden"
      ? Effect.fail(new HttpApiError.Forbidden())
      : Effect.fail(new HttpApiError.BadRequest()),
  DatabaseError: (_: DatabaseError) => Effect.die(_),
} as const

/** Error handler for attachment endpoints. */
export const attachmentErrors = {
  AttachmentError: (e: AttachmentError) =>
    e.reason === "not_found"
      ? Effect.fail(new HttpApiError.NotFound())
      : e.reason === "forbidden"
        ? Effect.fail(new HttpApiError.Forbidden())
        : Effect.fail(new HttpApiError.BadRequest()),
  DatabaseError: (_: DatabaseError) => Effect.die(_),
} as const

/** Error handler for guard endpoints. */
export const guardErrors = {
  GuardError: (_: GuardError) => Effect.fail(new HttpApiError.Forbidden()),
  DatabaseError: (_: DatabaseError) => Effect.die(_),
} as const
