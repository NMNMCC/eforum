import {Array, Option} from "effect"

/** Coalesced author display name: prefers profile display_name, falls back to user.name */
export const authorName = (user: {name: string; profile?: {display_name: string | null} | null}) =>
  user.profile?.display_name ?? user.name

/** Cursor-based pagination helper. Expects rows fetched with `limit + 1`. */
export const paginate = <T>(
  rows: T[],
  limit: number,
  getCursor: (last: T) => string
): {data: T[]; cursor: string | null} => {
  const hasMore = rows.length > limit
  const data = hasMore ? rows.slice(0, limit) : rows
  const cursor = hasMore ? getCursor(Array.last(data).pipe(Option.getOrThrow)) : null
  return {data, cursor}
}
