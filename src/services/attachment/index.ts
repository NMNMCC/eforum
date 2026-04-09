import {Effect, Layer, ServiceMap} from "effect"
import {eq} from "drizzle-orm"

import {Database, DatabaseError, schema} from "../database"
import {AttachmentError} from "./errors"

export {AttachmentError} from "./errors"

interface AttachmentShape {
  readonly create: (
    userId: string,
    data: {filename: string; contentType: string; size: number; r2Key: string}
  ) => Effect.Effect<{id: string}, DatabaseError>
  readonly linkToPost: (
    id: string,
    postId: string
  ) => Effect.Effect<void, AttachmentError | DatabaseError>
  readonly remove: (
    userId: string,
    id: string
  ) => Effect.Effect<void, AttachmentError | DatabaseError>
  readonly listForPost: (
    postId: string
  ) => Effect.Effect<
    Array<{id: string; filename: string; contentType: string; size: number}>,
    DatabaseError
  >
}

export class Attachment extends ServiceMap.Service<Attachment, AttachmentShape>()(
  "eforum/Attachment"
) {
  public static readonly layer = Layer.effect(
    Attachment,
    Effect.gen(function* () {
      const db = yield* Database

      const assertOwnership = (userId: string, id: string) =>
        Effect.gen(function* () {
          const rows = yield* db(drizzle =>
            drizzle
              .select({id: schema.attachments.id, userId: schema.attachments.user_id})
              .from(schema.attachments)
              .where(eq(schema.attachments.id, id))
              .limit(1)
          )
          if (rows.length === 0) {
            return yield* new AttachmentError({
              reason: "not_found",
              message: "Attachment not found",
            })
          }
          if (rows[0].userId !== userId) {
            return yield* new AttachmentError({
              reason: "forbidden",
              message: "Not the attachment owner",
            })
          }
        })

      return Attachment.of({
        create: (userId, data) =>
          Effect.gen(function* () {
            const rows = yield* db(drizzle =>
              drizzle
                .insert(schema.attachments)
                .values({
                  user_id: userId,
                  filename: data.filename,
                  content_type: data.contentType,
                  size: data.size,
                  r2_key: data.r2Key,
                })
                .returning({id: schema.attachments.id})
            )
            return {id: rows[0].id}
          }),

        linkToPost: (id, postId) =>
          Effect.gen(function* () {
            const rows = yield* db(drizzle =>
              drizzle
                .select({id: schema.attachments.id})
                .from(schema.attachments)
                .where(eq(schema.attachments.id, id))
                .limit(1)
            )
            if (rows.length === 0) {
              return yield* new AttachmentError({
                reason: "not_found",
                message: "Attachment not found",
              })
            }
            yield* db(drizzle =>
              drizzle
                .update(schema.attachments)
                .set({post_id: postId})
                .where(eq(schema.attachments.id, id))
            )
          }),

        remove: (userId, id) =>
          Effect.gen(function* () {
            yield* assertOwnership(userId, id)
            yield* db(drizzle =>
              drizzle.delete(schema.attachments).where(eq(schema.attachments.id, id))
            )
          }),

        listForPost: postId =>
          db(drizzle =>
            drizzle
              .select({
                id: schema.attachments.id,
                filename: schema.attachments.filename,
                contentType: schema.attachments.content_type,
                size: schema.attachments.size,
              })
              .from(schema.attachments)
              .where(eq(schema.attachments.post_id, postId))
          ),
      })
    })
  )
}
