# Deportes Don Rupa

Sales and inventory administration for one store: users, customers, products
with variants, point of sale, inventory and movement history, and an
administrator dashboard of sales, costs and profit margins.

Next.js 16 · Supabase (Postgres, Auth, Storage) · shadcn/ui · Tailwind CSS 4

## Run it locally

Requirements: Node 22.18 or later, pnpm 11 and Docker running.

```bash
pnpm install
pnpm db:start                          # Supabase in Docker, applies migrations
pnpm exec supabase status -o env       # prints the local URL and keys
```

Define these variables in your
[local Next.js environment file](https://nextjs.org/docs/app/guides/environment-variables).
Git already ignores it.

| Variable | Value from `supabase status` | Visible in the browser |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `API_URL` | Yes |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `PUBLISHABLE_KEY` | Yes |
| `SUPABASE_SECRET_KEY` | `SECRET_KEY` | **No, server only** |
| `BOOTSTRAP_ADMIN_EMAIL` | Your choice | No |
| `BOOTSTRAP_ADMIN_PASSWORD` | Your choice, at least 10 characters | No |
| `BOOTSTRAP_ADMIN_NAME` | Optional, defaults to `Administrador` | No |
| `NEXT_PUBLIC_STORE_TIME_ZONE` | Optional, defaults to `America/Guayaquil` | Yes |

```bash
pnpm bootstrap     # creates the first administrator; safe to repeat
pnpm dev           # http://localhost:3000
```

The first login asks for a new password. There is no public sign-up: the
administrator creates the other users under **Usuarios**.

## Commands

| Command | What it does |
|---|---|
| `pnpm test` | Unit tests |
| `pnpm test:db` | Database rules and permissions (pgTAP) |
| `pnpm test:e2e` | Browser tests; they add data to the local database. First run `pnpm exec playwright install chromium` |
| `pnpm lint` / `pnpm typecheck` / `pnpm build` | Static checks and production build |
| `pnpm db:reset` | Recreates the local database. **Deletes local data** |
| `pnpm db:types` | Regenerates the TypeScript types after a migration |

## Publish the development environment

See [docs/development-environment.md](docs/development-environment.md).

## Structure

```
src/app/            routes only; they compose modules
src/modules/<name>/ one folder per business module
src/shared/         UI components, Supabase clients and helpers
supabase/           migrations and database tests
```

A module is imported through `@/modules/<name>` (components and types) or
`@/modules/<name>/server` (server-only queries). ESLint rejects anything deeper,
and `src/shared` cannot import modules.
