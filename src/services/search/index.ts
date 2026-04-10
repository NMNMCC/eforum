import {Effect, Layer, ServiceMap} from "effect"
import {eq, or, sql} from "drizzle-orm"
import {parse as uuidParse, stringify as uuidStringify} from "uuid"

import {Database, DatabaseError, schema} from "../database"

interface PostSearchResult {
  id: string
  title: string
  snippet: string | null
  userId: string
  sectionId: string
  createdAt: Date
  commentCount: number
  authorName: string
  sectionName: string
}

interface UserSearchResult {
  userId: string
  displayName: string | null
  avatarUrl: string | null
  username: string
}

interface TagSearchResult {
  id: string
  name: string
  postCount: number
}

/** Strip FTS5 special characters and build a safe query string. */
const sanitizeFtsQuery = (raw: string): string => {
  const cleaned = raw.replace(/[*()":^{}[\]\\]/g, "").trim()
  const terms = cleaned.split(/\s+/).filter(t => t.length > 0)
  if (terms.length === 0) return ""
  return terms.map(t => `"${t}"`).join(" ")
}

/** Escape LIKE special characters so they match literally. */
const escapeLike = (raw: string): string => raw.replace(/[%_]/g, ch => `\\${ch}`)

interface SearchShape {
  readonly searchPosts: (
    query: string,
    opts?: {sectionId?: string; limit?: number; offset?: number}
  ) => Effect.Effect<PostSearchResult[], DatabaseError>
  readonly searchUsers: (query: string) => Effect.Effect<UserSearchResult[], DatabaseError>
  readonly searchTags: (query: string) => Effect.Effect<TagSearchResult[], DatabaseError>
}

interface RawPostRow {
  id: ArrayBuffer
  title: string
  snippet: string | null
  user_id: string
  section_id: ArrayBuffer
  created_at: number
  comment_count: number
  authorName: string
  sectionName: string
}

export class Search extends ServiceMap.Service<Search, SearchShape>()("eforum/Search") {
  public static readonly layer = Layer.effect(
    Search,
    Effect.gen(function* () {
      const db = yield* Database

      return Search.of({
        searchPosts: (query, opts) =>
          Effect.gen(function* () {
            if (query.trim().length < 2) return []
            const ftsQuery = sanitizeFtsQuery(query)
            if (!ftsQuery) return []

            const limit = Math.min(opts?.limit ?? 20, 20)
            const offset = opts?.offset ?? 0

            const sectionClause = opts?.sectionId
              ? sql` AND p.section_id = ${uuidParse(opts.sectionId)}`
              : sql``

            const rows = yield* db(drizzle =>
              drizzle.all<RawPostRow>(sql`
                SELECT
                  p.id,
                  p.title,
                  snippet(posts_fts, 1, '', '', '...', 40) as snippet,
                  p.user_id,
                  p.section_id,
                  p.created_at,
                  p.comment_count,
                  coalesce(up.display_name, u.name) as authorName,
                  s.name as sectionName
                FROM posts_fts
                INNER JOIN posts p ON p.rowid = posts_fts.rowid
                INNER JOIN users u ON p.user_id = u.id
                LEFT JOIN user_profiles up ON p.user_id = up.user_id
                INNER JOIN sections s ON p.section_id = s.id
                WHERE posts_fts MATCH ${ftsQuery}
                  AND p.status = 'active'
                  ${sectionClause}
                ORDER BY rank
                LIMIT ${limit} OFFSET ${offset}
              `)
            )

            return rows.map(r => ({
              id: r.id instanceof ArrayBuffer ? uuidStringify(new Uint8Array(r.id)) : String(r.id),
              title: r.title,
              snippet: r.snippet,
              userId: r.user_id,
              sectionId:
                r.section_id instanceof ArrayBuffer
                  ? uuidStringify(new Uint8Array(r.section_id))
                  : String(r.section_id),
              createdAt: new Date(r.created_at),
              commentCount: r.comment_count,
              authorName: r.authorName,
              sectionName: r.sectionName,
            }))
          }),

        searchUsers: query =>
          Effect.gen(function* () {
            if (!query.trim()) return []
            const pattern = `%${escapeLike(query)}%`
            return yield* db(drizzle =>
              drizzle
                .select({
                  userId: schema.user_profiles.user_id,
                  displayName: schema.user_profiles.display_name,
                  avatarUrl: schema.user_profiles.avatar_url,
                  username: sql<string>`coalesce(${schema.users.name}, '')`,
                })
                .from(schema.user_profiles)
                .leftJoin(schema.users, eq(schema.users.id, schema.user_profiles.user_id))
                .where(
                  or(
                    sql`${schema.user_profiles.display_name} LIKE ${pattern} ESCAPE '\\'`,
                    sql`${schema.users.name} LIKE ${pattern} ESCAPE '\\'`
                  )
                )
                .limit(20)
            )
          }),

        searchTags: query =>
          Effect.gen(function* () {
            if (!query.trim()) return []
            const pattern = `%${escapeLike(query)}%`
            return yield* db(drizzle =>
              drizzle
                .select({
                  id: schema.tags.id,
                  name: schema.tags.name,
                  postCount: schema.tags.post_count,
                })
                .from(schema.tags)
                .where(sql`${schema.tags.name} LIKE ${pattern} ESCAPE '\\'`)
                .limit(20)
            )
          }),
      })
    })
  )
}
