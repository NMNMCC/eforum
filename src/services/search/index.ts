import {Effect, Layer, ServiceMap} from "effect"
import {eq, like, or, sql} from "drizzle-orm"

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

interface SearchShape {
  readonly searchPosts: (
    query: string,
    opts?: {sectionId?: string; limit?: number; offset?: number}
  ) => Effect.Effect<PostSearchResult[], DatabaseError>
  readonly searchUsers: (query: string) => Effect.Effect<UserSearchResult[], DatabaseError>
  readonly searchTags: (query: string) => Effect.Effect<TagSearchResult[], DatabaseError>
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
            const pattern = `%${query}%`
            const limit = Math.min(opts?.limit ?? 20, 20)
            const offset = opts?.offset ?? 0

            const conditions = [
              or(like(schema.posts.title, pattern), like(schema.posts.content, pattern)),
              eq(schema.posts.status, "active"),
            ]

            if (opts?.sectionId) {
              conditions.push(eq(schema.posts.section_id, opts.sectionId))
            }

            const rows = yield* db(drizzle =>
              drizzle
                .select({
                  id: schema.posts.id,
                  title: schema.posts.title,
                  content: schema.posts.content,
                  userId: schema.posts.user_id,
                  sectionId: schema.posts.section_id,
                  createdAt: schema.posts.createdAt,
                  commentCount: schema.posts.comment_count,
                  authorName: sql<string>`coalesce(${schema.user_profiles.display_name}, ${schema.users.name})`,
                  sectionName: schema.sections.name,
                })
                .from(schema.posts)
                .innerJoin(schema.users, eq(schema.posts.user_id, schema.users.id))
                .leftJoin(
                  schema.user_profiles,
                  eq(schema.posts.user_id, schema.user_profiles.user_id)
                )
                .innerJoin(schema.sections, eq(schema.posts.section_id, schema.sections.id))
                .where(sql`${sql.join(conditions, sql` AND `)}`)
                .limit(limit)
                .offset(offset)
                .orderBy(schema.posts.createdAt)
            )

            return rows.map(r => ({
              id: r.id,
              title: r.title,
              snippet: r.content ? r.content.slice(0, 200) : null,
              userId: r.userId,
              sectionId: r.sectionId,
              createdAt: r.createdAt,
              commentCount: r.commentCount,
              authorName: r.authorName,
              sectionName: r.sectionName,
            }))
          }),

        searchUsers: query =>
          Effect.gen(function* () {
            if (!query.trim()) return []
            const pattern = `%${query}%`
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
                    like(schema.user_profiles.display_name, pattern),
                    like(schema.users.name, pattern)
                  )
                )
                .limit(20)
            )
          }),

        searchTags: query =>
          Effect.gen(function* () {
            if (!query.trim()) return []
            const pattern = `%${query}%`
            return yield* db(drizzle =>
              drizzle
                .select({
                  id: schema.tags.id,
                  name: schema.tags.name,
                  postCount: schema.tags.post_count,
                })
                .from(schema.tags)
                .where(like(schema.tags.name, pattern))
                .limit(20)
            )
          }),
      })
    })
  )
}
