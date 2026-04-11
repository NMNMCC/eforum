# eforum

Forum system built on Cloudflare Workers + Effect v4 + Drizzle ORM.

## Architecture

- **Effect v4** functional effect system for all async/error handling
- **Cloudflare Workers** serverless runtime with D1 (SQLite), KV, R2
- **Drizzle ORM** type-safe query builder for D1
- **better-auth** authentication (email+password + GitHub OAuth)

## Key patterns

- Services use `ServiceMap.Service<X, Shape>()("eforum/X")` with `static readonly layer`
- Each service is a single `index.ts` ordered: ServiceShape → Service → Data → Helpers → Errors
- Errors use `Schema.TaggedErrorClass` with reason literals
- HttpApi splits interfaces (schemas) from implementations (handlers)
- Layer composition flows bottom-up: Config → Infra → Domain → API
- Database queries wrapped in Effect via `db(drizzle => ...)` pattern
- Use `Array.head` / `Array.last` from Effect instead of `[0]` indexing for type safety

## Commands

- `yarn dev` — local dev server
- `yarn deploy` — deploy to Cloudflare
- `yarn gen` — generate worker types
- `yarn database:generate` — generate Drizzle migrations
- `yarn database:migrate` — apply migrations
- `yarn auth:gen` — generate auth schema
- `yarn test` — run tests
- `yarn format` — format code with Prettier

## Warnings

- Always use `Effect.gen(function* () { ... })`, never async/await inside services
- Use `yield*` (not `yield`) for Effect operations
- Import HTTP modules from `effect/unstable/http` and `effect/unstable/httpapi`
- Package manager is Yarn 4 — do not use npm
