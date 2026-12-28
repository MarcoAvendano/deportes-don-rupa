# Development environment: Vercel + Supabase

The project has two environments and no production one:

| Environment | App | Database |
|---|---|---|
| Local | `pnpm dev` | Supabase in Docker |
| Development | Vercel, from the `develop` branch | One Supabase cloud project |

They share nothing: products, users and sales are not copied from one to the other.

## 1. Supabase

1. Create a project in the [dashboard](https://supabase.com/dashboard) and keep the database password in a password manager.
2. Link it and review what will change **before** applying anything:

   ```bash
   pnpm exec supabase login
   pnpm exec supabase link --project-ref <project-ref>
   pnpm exec supabase db push --remote --dry-run
   pnpm exec supabase config diff
   ```

3. Apply the migrations and the configuration. `config push` shows the differences and asks before writing:

   ```bash
   pnpm exec supabase db push --remote
   pnpm exec supabase config push
   ```

4. In the dashboard, check these settings by hand:
   - **Authentication > Sign In / Providers**: new sign-ups are **disabled**.
   - **Authentication > Rate Limits**: turn on **Enable IP address forwarding**. The app signs people in from its server; without this, Supabase counts every visitor as one and someone guessing passwords could block the whole store.
   - **Authentication > URL Configuration**: the site URL is the Vercel address. `config push` sends the local one, so set it again after each push.

> Never run `db reset --remote`: it deletes everything in the cloud database.

## 2. Vercel

1. Import the Git repository. Vercel detects Next.js and pnpm; no build setting needs to change.
2. In **Settings > Environments**, set `develop` as the branch of the main deployment.
3. Choose the function region closest to the Supabase project (**Settings > Functions**). Every page makes several database calls, so distance is very noticeable.
4. Add the variables. The values are under **Project Settings > API Keys** in Supabase:

   | Variable | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` |
   | `SUPABASE_SECRET_KEY` | `sb_secret_…`, marked as **Sensitive** |
   | `NEXT_PUBLIC_STORE_TIME_ZONE` | Optional, `America/Guayaquil` by default |

   Use the new keys, not the legacy `anon` and `service_role` ones: IP forwarding rejects those. `NEXT_PUBLIC_` values are fixed at build time, so redeploy after changing them.
5. Other branches get preview deployments that would use the same database. Either protect them (**Settings > Deployment Protection**) or leave these variables out of the Preview environment.

The `BOOTSTRAP_ADMIN_*` variables do not belong in Vercel.

## 3. First administrator

Run it once from your computer. `read -rs` asks for both secrets without showing them or leaving them in the shell history, and the parentheses drop the variables at the end, so your local ones are not replaced:

```bash
(
  printf 'Secret key: '; read -rs SUPABASE_SECRET_KEY; echo
  printf 'Temporary password: '; read -rs BOOTSTRAP_ADMIN_PASSWORD; echo
  export SUPABASE_SECRET_KEY BOOTSTRAP_ADMIN_PASSWORD
  export NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
  export BOOTSTRAP_ADMIN_EMAIL=<email>
  pnpm bootstrap
)
```

## 4. Check it

- `/login` opens and `/products` redirects to it without a session.
- The administrator signs in and has to change the password.
- Creating a product with an image shows the image in the list.
- Selling one unit lowers the stock and writes its movement.
- A seller does not see Productos, Inventario or Usuarios.

## Later changes

Merge to `develop`, then `supabase db push --remote`. When a migration changes something the running version uses, apply the migration first if it only adds, and deploy first if it removes. Migrations already applied to the cloud are never edited: add a new one.

## Known limits

- Free Supabase projects pause after a period without use and have no automatic backups. Check your plan before trusting it with real sales.
- There is no email recovery: an administrator resets passwords from **Usuarios**.
- End-to-end tests refuse to run against anything but a local Supabase.
