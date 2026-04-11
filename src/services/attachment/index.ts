import {Array, Data, Effect, Layer, Option, Schema, ServiceMap} from "effect"
import {and, eq, inArray, lt, sql} from "drizzle-orm"

import type {AttachmentCategory, AttachmentTarget} from "../../enums"
import {pickDefined} from "../_"
import {Database, DatabaseError, schema} from "../database"
import {paginate} from "../database/helpers"

// ── ServiceShape ──

interface AttachmentShape {
  // Extension Group Admin
  readonly createExtensionGroup: (data: {
    name: string
    category: AttachmentCategory
    maxFilesize?: number
  }) => Effect.Effect<{id: string}, DatabaseError>
  readonly updateExtensionGroup: (
    id: string,
    updates: {
      name?: string
      category?: AttachmentCategory
      allowGroup?: boolean
      maxFilesize?: number
    }
  ) => Effect.Effect<void, AttachmentError | DatabaseError>
  readonly removeExtensionGroup: (
    id: string
  ) => Effect.Effect<void, AttachmentError | DatabaseError>
  readonly listExtensionGroups: () => Effect.Effect<ExtensionGroupInfo[], DatabaseError>
  readonly getExtensionGroup: (
    id: string
  ) => Effect.Effect<ExtensionGroupDetail, AttachmentError | DatabaseError>

  // Extension Registry Admin
  readonly addExtension: (
    groupId: string,
    ext: string
  ) => Effect.Effect<{id: string}, AttachmentError | DatabaseError>
  readonly removeExtension: (id: string) => Effect.Effect<void, AttachmentError | DatabaseError>
  readonly listExtensions: (groupId?: string) => Effect.Effect<ExtensionInfo[], DatabaseError>

  // Upload Validation
  readonly validateUpload: (
    filename: string,
    size: number
  ) => Effect.Effect<
    {groupId: string; extension: string; category: AttachmentCategory},
    AttachmentError | DatabaseError
  >

  // Attachment CRUD
  readonly create: (
    userId: string,
    data: {
      filename: string
      extension: string
      contentType: string
      size: number
      key: string
      groupId: string
      thumbnailKey?: string
    }
  ) => Effect.Effect<{id: string}, DatabaseError>
  readonly get: (id: string) => Effect.Effect<AttachmentInfo, AttachmentError | DatabaseError>
  readonly remove: (
    userId: string,
    id: string,
    opts?: {bypassOwnership?: boolean}
  ) => Effect.Effect<{key: string; thumbnailKey: string | null}, AttachmentError | DatabaseError>

  // Linking Lifecycle
  readonly link: (
    id: string,
    target: AttachmentTarget,
    targetId: string
  ) => Effect.Effect<void, AttachmentError | DatabaseError>
  readonly unlink: (id: string) => Effect.Effect<void, AttachmentError | DatabaseError>

  // Download Tracking
  readonly incrementDownloadCount: (id: string) => Effect.Effect<void, DatabaseError>

  // Query Operations
  readonly listForTarget: (
    target: AttachmentTarget,
    targetId: string
  ) => Effect.Effect<AttachmentInfo[], DatabaseError>
  readonly listForUser: (
    userId: string,
    opts?: {cursor?: string; limit?: number}
  ) => Effect.Effect<{data: AttachmentInfo[]; cursor: string | null}, DatabaseError>
  readonly listOrphans: (userId: string) => Effect.Effect<AttachmentInfo[], DatabaseError>

  // Bulk Operations
  readonly removeAllForTarget: (
    target: AttachmentTarget,
    targetId: string
  ) => Effect.Effect<Array<{key: string; thumbnailKey: string | null}>, DatabaseError>
  readonly cleanupOrphans: (
    olderThanMs: number
  ) => Effect.Effect<Array<{key: string; thumbnailKey: string | null}>, DatabaseError>

  // Thumbnail
  readonly setThumbnail: (
    id: string,
    thumbnailKey: string
  ) => Effect.Effect<void, AttachmentError | DatabaseError>
}

// ── Service ──

export class Attachment extends ServiceMap.Service<Attachment, AttachmentShape>()(
  "eforum/Attachment"
) {
  public static readonly layer = Layer.effect(
    Attachment,
    Effect.gen(function* () {
      const db = yield* Database

      // ── Helpers ──

      const assertOwnership = (userId: string, id: string) =>
        Effect.gen(function* () {
          const rows = yield* db(drizzle =>
            drizzle
              .select({id: schema.attachments.id, userId: schema.attachments.user_id})
              .from(schema.attachments)
              .where(eq(schema.attachments.id, id))
              .limit(1)
          )
          const row = yield* Array.head(rows).pipe(
            Option.match({
              onNone: () =>
                Effect.fail(
                  new AttachmentError({reason: "not_found", message: "Attachment not found"})
                ),
              onSome: Effect.succeed,
            })
          )
          if (row.userId !== userId) {
            return yield* new AttachmentError({reason: "forbidden", message: "Not the owner"})
          }
          return row
        })

      const resolveExtension = (filename: string) =>
        Effect.gen(function* () {
          const ext = filename.split(".").pop()?.toLowerCase() ?? ""
          if (!ext) {
            return yield* new AttachmentError({
              reason: "extension_not_allowed",
              message: "No file extension",
            })
          }
          const rows = yield* db(drizzle =>
            drizzle
              .select({
                groupId: schema.extensions.group_id,
                groupName: schema.extension_groups.name,
                category: schema.extension_groups.category,
                allowGroup: schema.extension_groups.allow_group,
                maxFilesize: schema.extension_groups.max_filesize,
              })
              .from(schema.extensions)
              .innerJoin(
                schema.extension_groups,
                eq(schema.extensions.group_id, schema.extension_groups.id)
              )
              .where(eq(schema.extensions.extension, ext))
              .limit(1)
          )
          const row = yield* Array.head(rows).pipe(
            Option.match({
              onNone: () =>
                Effect.fail(
                  new AttachmentError({
                    reason: "extension_not_allowed",
                    message: `Extension .${ext} not allowed`,
                  })
                ),
              onSome: Effect.succeed,
            })
          )
          if (!row.allowGroup) {
            return yield* new AttachmentError({
              reason: "group_disabled",
              message: `Group ${row.groupName} is disabled`,
            })
          }
          return {
            groupId: row.groupId,
            extension: ext,
            category: row.category as AttachmentCategory,
            maxFilesize: row.maxFilesize,
          }
        })

      const getGlobalMaxFilesize = () =>
        db(drizzle =>
          drizzle
            .select({value: schema.site_config.value})
            .from(schema.site_config)
            .where(eq(schema.site_config.key, "max_filesize"))
            .limit(1)
        ).pipe(
          Effect.map(rows => (rows.length > 0 ? parseInt(rows[0].value, 10) : 2 * 1024 * 1024))
        )

      const mapAttachment = (r: {
        id: string
        user_id: string
        target: string | null
        target_id: string | null
        filename: string
        extension: string
        content_type: string
        size: number
        key: string
        group_id: string | null
        is_orphan: boolean
        download_count: number
        has_thumbnail: boolean
        thumbnail_key: string | null
        createdAt: Date
        updatedAt: Date
        group_name?: string | null
        group_category?: string | null
      }): AttachmentInfo =>
        new AttachmentInfo({
          id: r.id,
          userId: r.user_id,
          target: r.target as AttachmentTarget | null,
          targetId: r.target_id,
          filename: r.filename,
          extension: r.extension,
          contentType: r.content_type,
          size: r.size,
          key: r.key,
          groupId: r.group_id,
          category: (r.group_category as AttachmentCategory) ?? null,
          isOrphan: r.is_orphan,
          downloadCount: r.download_count,
          hasThumbnail: r.has_thumbnail,
          thumbnailKey: r.thumbnail_key,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        })

      const selectAttachments = () => ({
        id: schema.attachments.id,
        user_id: schema.attachments.user_id,
        target: schema.attachments.target,
        target_id: schema.attachments.target_id,
        filename: schema.attachments.filename,
        extension: schema.attachments.extension,
        content_type: schema.attachments.content_type,
        size: schema.attachments.size,
        key: schema.attachments.key,
        group_id: schema.attachments.group_id,
        is_orphan: schema.attachments.is_orphan,
        download_count: schema.attachments.download_count,
        has_thumbnail: schema.attachments.has_thumbnail,
        thumbnail_key: schema.attachments.thumbnail_key,
        createdAt: schema.attachments.createdAt,
        updatedAt: schema.attachments.updatedAt,
        group_name: schema.extension_groups.name,
        group_category: schema.extension_groups.category,
      })

      const queryAttachments = (condition: ReturnType<typeof and>) =>
        db(drizzle =>
          drizzle
            .select(selectAttachments())
            .from(schema.attachments)
            .leftJoin(
              schema.extension_groups,
              eq(schema.attachments.group_id, schema.extension_groups.id)
            )
            .where(condition)
        ).pipe(Effect.map(rows => rows.map(mapAttachment)))

      return Attachment.of({
        // ── Extension Group Admin ──

        createExtensionGroup: data =>
          Effect.gen(function* () {
            const rows = yield* db(drizzle =>
              drizzle
                .insert(schema.extension_groups)
                .values({
                  name: data.name,
                  category: data.category,
                  max_filesize: data.maxFilesize ?? 0,
                })
                .returning({id: schema.extension_groups.id})
            )
            return {id: Array.head(rows).pipe(Option.getOrThrow).id}
          }),

        updateExtensionGroup: (id, updates) =>
          Effect.gen(function* () {
            const existing = yield* db(d =>
              d.query.extension_groups.findFirst({where: {id}, columns: {id: true}})
            )
            if (!existing) {
              return yield* new AttachmentError({
                reason: "not_found",
                message: "Extension group not found",
              })
            }
            const set = pickDefined({
              name: updates.name,
              category: updates.category,
              allow_group: updates.allowGroup,
              max_filesize: updates.maxFilesize,
            })
            if (Object.keys(set).length > 0) {
              yield* db(d =>
                d.update(schema.extension_groups).set(set).where(eq(schema.extension_groups.id, id))
              )
            }
          }),

        removeExtensionGroup: id =>
          Effect.gen(function* () {
            const existing = yield* db(d =>
              d.query.extension_groups.findFirst({
                where: {id},
                columns: {id: true},
                with: {extensions: {columns: {id: true}, limit: 1}},
              })
            )
            if (!existing) {
              return yield* new AttachmentError({
                reason: "not_found",
                message: "Extension group not found",
              })
            }
            if (existing.extensions.length > 0) {
              return yield* new AttachmentError({
                reason: "group_not_empty",
                message: "Remove all extensions from the group first",
              })
            }
            yield* db(d =>
              d.delete(schema.extension_groups).where(eq(schema.extension_groups.id, id))
            )
          }),

        listExtensionGroups: () =>
          db(drizzle =>
            drizzle
              .select({
                id: schema.extension_groups.id,
                name: schema.extension_groups.name,
                category: schema.extension_groups.category,
                allowGroup: schema.extension_groups.allow_group,
                maxFilesize: schema.extension_groups.max_filesize,
                extensionCount: sql<number>`(
                  select count(*) from extensions
                  where extensions.group_id = extension_groups.id
                )`,
                createdAt: schema.extension_groups.createdAt,
                updatedAt: schema.extension_groups.updatedAt,
              })
              .from(schema.extension_groups)
              .orderBy(schema.extension_groups.name)
          ).pipe(
            Effect.map(rows =>
              rows.map(
                r =>
                  new ExtensionGroupInfo({
                    id: r.id,
                    name: r.name,
                    category: r.category as AttachmentCategory,
                    allowGroup: r.allowGroup,
                    maxFilesize: r.maxFilesize,
                    extensionCount: r.extensionCount,
                    createdAt: r.createdAt,
                    updatedAt: r.updatedAt,
                  })
              )
            )
          ),

        getExtensionGroup: id =>
          Effect.gen(function* () {
            const row = yield* db(d =>
              d.query.extension_groups.findFirst({
                where: {id},
                with: {extensions: {columns: {id: true, extension: true}}},
              })
            )
            if (!row) {
              return yield* new AttachmentError({
                reason: "not_found",
                message: "Extension group not found",
              })
            }
            return new ExtensionGroupDetail({
              id: row.id,
              name: row.name,
              category: row.category as AttachmentCategory,
              allowGroup: row.allow_group,
              maxFilesize: row.max_filesize,
              extensions: row.extensions,
              createdAt: row.createdAt,
              updatedAt: row.updatedAt,
            })
          }),

        // ── Extension Registry Admin ──

        addExtension: (groupId, ext) =>
          Effect.gen(function* () {
            const normalized = ext.toLowerCase().replace(/^\./, "")
            const existing = yield* db(d =>
              d.query.extensions.findFirst({where: {extension: normalized}, columns: {id: true}})
            )
            if (existing) {
              return yield* new AttachmentError({
                reason: "duplicate_extension",
                message: `Extension .${normalized} already registered`,
              })
            }
            const group = yield* db(d =>
              d.query.extension_groups.findFirst({where: {id: groupId}, columns: {id: true}})
            )
            if (!group) {
              return yield* new AttachmentError({
                reason: "not_found",
                message: "Extension group not found",
              })
            }
            const rows = yield* db(drizzle =>
              drizzle
                .insert(schema.extensions)
                .values({group_id: groupId, extension: normalized})
                .returning({id: schema.extensions.id})
            )
            return {id: Array.head(rows).pipe(Option.getOrThrow).id}
          }),

        removeExtension: id =>
          Effect.gen(function* () {
            const existing = yield* db(d =>
              d.query.extensions.findFirst({where: {id}, columns: {id: true}})
            )
            if (!existing) {
              return yield* new AttachmentError({
                reason: "not_found",
                message: "Extension not found",
              })
            }
            yield* db(d => d.delete(schema.extensions).where(eq(schema.extensions.id, id)))
          }),

        listExtensions: groupId =>
          Effect.gen(function* () {
            const rows = yield* db(drizzle =>
              drizzle
                .select({
                  id: schema.extensions.id,
                  groupId: schema.extensions.group_id,
                  groupName: schema.extension_groups.name,
                  extension: schema.extensions.extension,
                  category: schema.extension_groups.category,
                })
                .from(schema.extensions)
                .innerJoin(
                  schema.extension_groups,
                  eq(schema.extensions.group_id, schema.extension_groups.id)
                )
                .where(groupId ? eq(schema.extensions.group_id, groupId) : undefined)
                .orderBy(schema.extensions.extension)
            )
            return rows.map(
              r =>
                new ExtensionInfo({
                  id: r.id,
                  groupId: r.groupId,
                  groupName: r.groupName,
                  extension: r.extension,
                  category: r.category as AttachmentCategory,
                })
            )
          }),

        // ── Upload Validation ──

        validateUpload: (filename, size) =>
          Effect.gen(function* () {
            const resolved = yield* resolveExtension(filename)
            const maxFilesize =
              resolved.maxFilesize > 0 ? resolved.maxFilesize : yield* getGlobalMaxFilesize()
            if (size > maxFilesize) {
              return yield* new AttachmentError({
                reason: "too_large",
                message: `File size ${size} exceeds limit ${maxFilesize}`,
              })
            }
            return {
              groupId: resolved.groupId,
              extension: resolved.extension,
              category: resolved.category,
            }
          }),

        // ── Attachment CRUD ──

        create: (userId, data) =>
          Effect.gen(function* () {
            const rows = yield* db(drizzle =>
              drizzle
                .insert(schema.attachments)
                .values({
                  user_id: userId,
                  filename: data.filename,
                  extension: data.extension,
                  content_type: data.contentType,
                  size: data.size,
                  key: data.key,
                  group_id: data.groupId,
                  has_thumbnail: !!data.thumbnailKey,
                  thumbnail_key: data.thumbnailKey ?? null,
                })
                .returning({id: schema.attachments.id})
            )
            return {id: Array.head(rows).pipe(Option.getOrThrow).id}
          }),

        get: id =>
          queryAttachments(eq(schema.attachments.id, id)).pipe(
            Effect.flatMap(rows =>
              Array.head(rows).pipe(
                Option.match({
                  onNone: () =>
                    Effect.fail(
                      new AttachmentError({reason: "not_found", message: "Attachment not found"})
                    ),
                  onSome: Effect.succeed,
                })
              )
            )
          ),

        remove: (userId, id, opts) =>
          Effect.gen(function* () {
            if (!opts?.bypassOwnership) {
              yield* assertOwnership(userId, id)
            }
            const rows = yield* db(drizzle =>
              drizzle
                .select({
                  key: schema.attachments.key,
                  thumbnailKey: schema.attachments.thumbnail_key,
                })
                .from(schema.attachments)
                .where(eq(schema.attachments.id, id))
                .limit(1)
            )
            const row = yield* Array.head(rows).pipe(
              Option.match({
                onNone: () =>
                  Effect.fail(
                    new AttachmentError({reason: "not_found", message: "Attachment not found"})
                  ),
                onSome: Effect.succeed,
              })
            )
            yield* db(drizzle =>
              drizzle.delete(schema.attachments).where(eq(schema.attachments.id, id))
            )
            return {key: row.key, thumbnailKey: row.thumbnailKey}
          }),

        // ── Linking Lifecycle ──

        link: (id, target, targetId) =>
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
                .set({target, target_id: targetId, is_orphan: false})
                .where(eq(schema.attachments.id, id))
            )
          }),

        unlink: id =>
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
                .set({target: null, target_id: null, is_orphan: true})
                .where(eq(schema.attachments.id, id))
            )
          }),

        // ── Download Tracking ──

        incrementDownloadCount: id =>
          db(drizzle =>
            drizzle
              .update(schema.attachments)
              .set({download_count: sql`${schema.attachments.download_count} + 1`})
              .where(eq(schema.attachments.id, id))
          ).pipe(Effect.asVoid),

        // ── Query Operations ──

        listForTarget: (target, targetId) =>
          queryAttachments(
            and(eq(schema.attachments.target, target), eq(schema.attachments.target_id, targetId))
          ),

        listForUser: (userId, opts) =>
          Effect.gen(function* () {
            const limit = opts?.limit ?? 20
            const condition = and(
              eq(schema.attachments.user_id, userId),
              opts?.cursor ? lt(schema.attachments.id, opts.cursor) : undefined
            )
            const rows = yield* db(drizzle =>
              drizzle
                .select(selectAttachments())
                .from(schema.attachments)
                .leftJoin(
                  schema.extension_groups,
                  eq(schema.attachments.group_id, schema.extension_groups.id)
                )
                .where(condition)
                .orderBy(sql`${schema.attachments.createdAt} desc`)
                .limit(limit + 1)
            )
            return paginate(rows.map(mapAttachment), limit, r => r.id)
          }),

        listOrphans: userId =>
          queryAttachments(
            and(eq(schema.attachments.user_id, userId), eq(schema.attachments.is_orphan, true))
          ),

        // ── Bulk Operations ──

        removeAllForTarget: (target, targetId) =>
          Effect.gen(function* () {
            const rows = yield* db(drizzle =>
              drizzle
                .select({
                  key: schema.attachments.key,
                  thumbnailKey: schema.attachments.thumbnail_key,
                })
                .from(schema.attachments)
                .where(
                  and(
                    eq(schema.attachments.target, target),
                    eq(schema.attachments.target_id, targetId)
                  )
                )
            )
            if (rows.length > 0) {
              yield* db(drizzle =>
                drizzle
                  .delete(schema.attachments)
                  .where(
                    and(
                      eq(schema.attachments.target, target),
                      eq(schema.attachments.target_id, targetId)
                    )
                  )
              )
            }
            return rows.map(r => ({key: r.key, thumbnailKey: r.thumbnailKey}))
          }),

        cleanupOrphans: olderThanMs =>
          Effect.gen(function* () {
            const threshold = new Date(Date.now() - olderThanMs)
            const rows = yield* db(drizzle =>
              drizzle
                .select({
                  id: schema.attachments.id,
                  key: schema.attachments.key,
                  thumbnailKey: schema.attachments.thumbnail_key,
                })
                .from(schema.attachments)
                .where(
                  and(
                    eq(schema.attachments.is_orphan, true),
                    lt(schema.attachments.createdAt, threshold)
                  )
                )
            )
            if (rows.length > 0) {
              yield* db(drizzle =>
                drizzle.delete(schema.attachments).where(
                  inArray(
                    schema.attachments.id,
                    rows.map(r => r.id)
                  )
                )
              )
            }
            return rows.map(r => ({key: r.key, thumbnailKey: r.thumbnailKey}))
          }),

        // ── Thumbnail ──

        setThumbnail: (id, thumbnailKey) =>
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
                .set({has_thumbnail: true, thumbnail_key: thumbnailKey})
                .where(eq(schema.attachments.id, id))
            )
          }),
      })
    })
  )
}

// ── Data ──

export class ExtensionGroupInfo extends Data.Class<{
  readonly id: string
  readonly name: string
  readonly category: AttachmentCategory
  readonly allowGroup: boolean
  readonly maxFilesize: number
  readonly extensionCount: number
  readonly createdAt: Date
  readonly updatedAt: Date
}> {}

export class ExtensionGroupDetail extends Data.Class<{
  readonly id: string
  readonly name: string
  readonly category: AttachmentCategory
  readonly allowGroup: boolean
  readonly maxFilesize: number
  readonly extensions: ReadonlyArray<{readonly id: string; readonly extension: string}>
  readonly createdAt: Date
  readonly updatedAt: Date
}> {}

export class ExtensionInfo extends Data.Class<{
  readonly id: string
  readonly groupId: string
  readonly groupName: string
  readonly extension: string
  readonly category: AttachmentCategory
}> {}

export class AttachmentInfo extends Data.Class<{
  readonly id: string
  readonly userId: string
  readonly target: AttachmentTarget | null
  readonly targetId: string | null
  readonly filename: string
  readonly extension: string
  readonly contentType: string
  readonly size: number
  readonly key: string
  readonly groupId: string | null
  readonly category: AttachmentCategory | null
  readonly isOrphan: boolean
  readonly downloadCount: number
  readonly hasThumbnail: boolean
  readonly thumbnailKey: string | null
  readonly createdAt: Date
  readonly updatedAt: Date
}> {}

// ── Errors ──

export class AttachmentError extends Schema.TaggedErrorClass<AttachmentError>()("AttachmentError", {
  reason: Schema.Literals([
    "not_found",
    "forbidden",
    "too_large",
    "extension_not_allowed",
    "group_disabled",
    "duplicate_extension",
    "group_not_empty",
  ]),
  message: Schema.String,
}) {}
