import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { publicEnv } from "./env";

/**
 * Bypasses RLS. Use it only for the Auth admin API, after checking that the
 * caller is an administrator.
 */
export function createAdminClient() {
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!secretKey) throw new Error("Missing environment variable: SUPABASE_SECRET_KEY");
  return createClient<Database>(publicEnv().url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
