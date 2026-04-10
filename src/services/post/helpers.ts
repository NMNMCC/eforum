import {Effect} from "effect"
import {eq} from "drizzle-orm"

import type {PostStatus} from "../../enums"
import type {DrizzleDatabaseEffect} from "../database"
import {schema} from "../database"
import {PostError} from "./errors"

export const setPostFlag = (
  db: DrizzleDatabaseEffect,
  id: string,
  set: Partial<{is_pinned: boolean; status: PostStatus}>
) =>
  Effect.gen(function* () {
    const post = yield* db(d => d.query.posts.findFirst({where: {id}}))
    if (!post) return yield* new PostError({reason: "not_found", message: "Post not found"})
    yield* db(d => d.update(schema.posts).set(set).where(eq(schema.posts.id, id)))
  })
