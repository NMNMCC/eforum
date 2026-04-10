import {Effect} from "effect"
import {eq, sql} from "drizzle-orm"

import type {VoteTarget} from "../../enums"
import type {DrizzleDatabaseEffect} from "../database"
import {schema} from "../database"

export const targetTable = {
  post: {
    table: schema.posts,
    score: schema.posts.vote_score,
    id: schema.posts.id,
    userId: schema.posts.user_id,
  },
  comment: {
    table: schema.comments,
    score: schema.comments.vote_score,
    id: schema.comments.id,
    userId: schema.comments.user_id,
  },
} as const

export const adjustScore = (
  db: DrizzleDatabaseEffect,
  target: VoteTarget,
  targetId: string,
  delta: number
) => {
  const t = targetTable[target]
  return db(drizzle =>
    drizzle
      .update(t.table)
      .set({vote_score: sql`${t.score} + ${delta}`})
      .where(eq(t.id, targetId))
  ).pipe(Effect.asVoid)
}
