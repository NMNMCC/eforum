import {Effect, Layer, ServiceMap} from "effect"
import {between, desc, gte, sql} from "drizzle-orm"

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

      const todayStr = () => {
        const d = new Date()
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
      }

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
                .where(sql`${schema.daily_stats.date} = ${date}`)
                .limit(1)
            )
            if (rows.length === 0) {
              return {date, newUsers: 0, newPosts: 0, newComments: 0, activeUsers: 0}
            }
            return rows[0]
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
              .where(sql`${schema.posts.status} = 'active'`)
              .orderBy(desc(schema.posts.vote_score))
              .limit(limit)
          ),

        activeUsers: limit =>
          Effect.gen(function* () {
            const postCounts = yield* db(drizzle =>
              drizzle
                .select({
                  userId: schema.posts.user_id,
                  count: sql<number>`count(*)`.as("post_count"),
                })
                .from(schema.posts)
                .groupBy(schema.posts.user_id)
            )

            const commentCounts = yield* db(drizzle =>
              drizzle
                .select({
                  userId: schema.comments.user_id,
                  count: sql<number>`count(*)`.as("comment_count"),
                })
                .from(schema.comments)
                .groupBy(schema.comments.user_id)
            )

            const map = new Map<string, {postCount: number; commentCount: number}>()
            for (const r of postCounts) {
              map.set(r.userId, {postCount: r.count, commentCount: 0})
            }
            for (const r of commentCounts) {
              const entry = map.get(r.userId)
              if (entry) {
                entry.commentCount = r.count
              } else {
                map.set(r.userId, {postCount: 0, commentCount: r.count})
              }
            }

            return Array.from(map.entries())
              .map(([userId, counts]) => ({userId, ...counts}))
              .sort((a, b) => b.postCount + b.commentCount - (a.postCount + a.commentCount))
              .slice(0, limit)
          }),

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

            yield* db(drizzle =>
              drizzle
                .insert(schema.daily_stats)
                .values({
                  date,
                  new_users: users[0].count,
                  new_posts: posts[0].count,
                  new_comments: comments[0].count,
                  active_users: activeRows[0].count,
                })
                .onConflictDoUpdate({
                  target: schema.daily_stats.date,
                  set: {
                    new_users: users[0].count,
                    new_posts: posts[0].count,
                    new_comments: comments[0].count,
                    active_users: activeRows[0].count,
                  },
                })
            )
          }),
      })
    })
  )
}
