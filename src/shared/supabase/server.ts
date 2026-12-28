import "server-only";
import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { sessionCookieOptions } from "./cookies";
import type { Database } from "./database.types";
import { publicEnv } from "./env";

/** Data API client acting as the signed-in user, so RLS always applies. */
export async function createClient() {
  const { url, publishableKey } = publicEnv();
  const cookieStore = await cookies();
  // Supabase compares the session expiry with the clock, so it is request work.
  await io();
  return createServerClient<Database>(url, publishableKey, {
    cookieOptions: sessionCookieOptions,
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot write cookies; proxy.ts refreshes them.
        }
      },
    },
  });
}
