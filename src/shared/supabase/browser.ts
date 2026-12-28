import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { publicEnv } from "./env";

/**
 * Anonymous client for the browser, which cannot read the session cookies. Use it
 * only for requests that carry their own authorization, such as signed uploads.
 */
export function createBrowserClient() {
  const { url, publishableKey } = publicEnv();
  return createClient<Database>(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
