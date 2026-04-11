import {Array, Effect, Layer, Option, ServiceMap} from "effect"
import {between, desc, eq, gte, sql} from "drizzle-orm"

import {Database, DatabaseError, schema} from "../database"

interface DailyStats {
  date: string
  newUsers: number
  newPosts: number
  newComments: number
  activeUsers: number
}

interface HotPost {
  id: string
  title: string
  voteScore: number
  commentCount: number
  userId: string
  sectionId: string
}

interface ActiveUser {
  userId: string
  postCount: number
  commentCount: number
}

interface StatsShape {
  readonly daily: () => Effect.Effect<DailyStats, DatabaseError>
  readonly hotPosts: (limit: number) => Effect.Effect<HotPost[], DatabaseError>
  readonly activeUsers: (limit: number) => Effect.Effect<ActiveUser[], DatabaseError>
  readonly growth: (from: string, to: string) => Effect.Effect<DailyStats[], DatabaseError>
  readonly snapshot: () => Effect.Effect<void, DatabaseError>
}

export class Stats extends ServiceMap.Service<Stats, StatsShape>()("eforum/Stats") {
  public static readonly layer = Layer.effect(
    Stats,
    Effect.gen(function* () {
      const db = yield* Database

      return Stats.of({
        daily: () =>
          Effect.gen(function* () {
            const date = todayStr()
            const rows = yield* db(drizzle =>
              drizzle
                .select({
                  date: schema.daily_stats.date,
                  newUsers: schema.daily_stats.new_users,
                  newPosts: schema.daily_stats.new_posts,
                  newComments: schema.daily_stats.new_comments,
                  activeUsers: schema.daily_stats.active_users,
                })
                .from(schema.daily_stats)
                .where(eq(schema.daily_stats.date, date))
                .limit(1)
            )
            return Array.head(rows).pipe(
              Option.getOrElse(() => ({
                date,
                newUsers: 0,
                newPosts: 0,
                newComments: 0,
                activeUsers: 0,
              }))
            )
          }),

        hotPosts: limit =>
          db(drizzle =>
            drizzle
              .select({
                id: schema.posts.id,
                title: schema.posts.title,
                voteScore: schema.posts.vote_score,
                commentCount: schema.posts.comment_count,
                userId: schema.posts.user_id,
                sectionId: schema.posts.section_id,
              })
              .from(schema.posts)
              .where(eq(schema.posts.status, "active"))
              .orderBy(desc(schema.posts.vote_score))
              .limit(limit)
          ),

        activeUsers: limit =>
          db(drizzle =>
            drizzle.all<{userId: string; postCount: number; commentCount: number}>(sql`
              SELECT user_id AS userId,
                SUM(post_count) AS postCount,
                SUM(comment_count) AS commentCount
              FROM (
                SELECT user_id, count(*) AS post_count, 0 AS comment_count FROM posts GROUP BY user_id
                UNION ALL
                SELECT user_id, 0, count(*) FROM comments GROUP BY user_id
              )
              GROUP BY user_id
              ORDER BY (postCount + commentCount) DESC
              LIMIT ${limit}
            `)
          ),

        growth: (from, to) =>
          db(drizzle =>
            drizzle
              .select({
                date: schema.daily_stats.date,
                newUsers: schema.daily_stats.new_users,
                newPosts: schema.daily_stats.new_posts,
                newComments: schema.daily_stats.new_comments,
                activeUsers: schema.daily_stats.active_users,
              })
              .from(schema.daily_stats)
              .where(between(schema.daily_stats.date, from, to))
              .orderBy(schema.daily_stats.date)
          ),

        snapshot: () =>
          Effect.gen(function* () {
            const date = todayStr()
            const startOfDay = new Date(date + "T00:00:00Z")
            const startMs = startOfDay.getTime()

            const [users, posts, comments] = yield* Effect.all([
              db(drizzle =>
                drizzle
                  .select({count: sql<number>`count(*)`})
                  .from(schema.users)
                  .where(gte(schema.users.createdAt, new Date(startMs)))
              ),
              db(drizzle =>
                drizzle
                  .select({count: sql<number>`count(*)`})
                  .from(schema.posts)
                  .where(gte(schema.posts.createdAt, new Date(startMs)))
              ),
              db(drizzle =>
                drizzle
                  .select({count: sql<number>`count(*)`})
                  .from(schema.comments)
                  .where(gte(schema.comments.createdAt, new Date(startMs)))
              ),
            ])

            const activeRows = yield* db(drizzle =>
              drizzle
                .select({count: sql<number>`count(distinct user_id)`})
                .from(schema.posts)
                .where(gte(schema.posts.createdAt, new Date(startMs)))
            )

            const u = Array.head(users).pipe(Option.getOrThrow)
            const p = Array.head(posts).pipe(Option.getOrThrow)
            const c = Array.head(comments).pipe(Option.getOrThrow)
            const a = Array.head(activeRows).pipe(Option.getOrThrow)

            yield* db(drizzle =>
              drizzle
                .insert(schema.daily_stats)
                .values({
                  date,
                  new_users: u.count,
                  new_posts: p.count,
                  new_comments: c.count,
                  active_users: a.count,
                })
                .onConflictDoUpdate({
                  target: schema.daily_stats.date,
                  set: {
                    new_users: u.count,
                    new_posts: p.count,
                    new_comments: c.count,
                    active_users: a.count,
                  },
                })
            )
          }),
      })
    })
  )
}

const todayStr = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}
