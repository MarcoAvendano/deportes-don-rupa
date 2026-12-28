# Deportes Don Rupa

Sales and inventory administration for one store: users, customers, products
with variants, point of sale, inventory and movement history.

Next.js 16 · Supabase (Postgres, Auth, Storage) · shadcn/ui · Tailwind CSS 4

## Run it locally

Requirements: Node 22, pnpm 11 and Docker running.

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

```bash
pnpm dev
```

## Commands

| Command | What it does |
|---|---|
| `pnpm test` | Unit tests |
| `pnpm test:db` | Database rules and permissions (pgTAP) |
| `pnpm lint` / `pnpm typecheck` / `pnpm build` | Static checks and production build |
| `pnpm db:reset` | Recreates the local database. **Deletes local data** |
| `pnpm db:types` | Regenerates the TypeScript types after a migration |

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
