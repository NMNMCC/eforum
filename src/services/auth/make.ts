import {drizzleAdapter} from "@better-auth/drizzle-adapter"
import {betterAuth} from "better-auth/minimal"

import {makeDrizzle} from "../database"

export const makeAuth = () => {
  const secret = String(process.env.BETTER_AUTH_SECRET ?? "")
  if (secret.length < 16) {
    throw new Error("BETTER_AUTH_SECRET must be set and at least 16 characters")
  }

  const baseURL = process.env.BETTER_AUTH_URL
  if (!baseURL) {
    throw new Error("BETTER_AUTH_URL must be set")
  }

  const githubClientId = process.env.GITHUB_CLIENT_ID
  const githubClientSecret = process.env.GITHUB_CLIENT_SECRET
  const hasGithub = Boolean(githubClientId && githubClientSecret)
  if (githubClientId && !githubClientSecret) {
    console.warn("GITHUB_CLIENT_ID is set but GITHUB_CLIENT_SECRET is missing — GitHub OAuth disabled")
  }

  return makeDrizzle().then(drizzle =>
    betterAuth({
      baseURL,
      emailAndPassword: {enabled: true},
      ...(hasGithub && {
        socialProviders: {
          github: {
            clientId: githubClientId!,
            clientSecret: githubClientSecret!,
          },
        },
      }),
      database: drizzleAdapter(drizzle, {
        provider: "sqlite",
        camelCase: false,
        transaction: false,
        usePlural: true,
      }),
    })
  )
}
