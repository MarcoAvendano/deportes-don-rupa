import "server-only";
import { createClient } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { publicEnv } from "./env";

/**
 * Checks a password on behalf of the visitor. Supabase limits sign-ins by IP
 * address and would otherwise see only the server, so one person guessing
 * passwords could lock everybody out. Forwarding the address needs the secret
 * key; the client is used for nothing else and keeps no session.
 */
export async function signInWithPassword(credentials: { email: string; password: string }) {
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!secretKey) throw new Error("Missing environment variable: SUPABASE_SECRET_KEY");

  // Vercel overwrites this header, so a visitor cannot choose its first value there.
  const address = (await headers()).get("x-forwarded-for")?.split(",")[0].trim();
  const client = createClient(publicEnv().url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: address ? { "Sb-Forwarded-For": address } : {} },
  });
  return client.auth.signInWithPassword(credentials);
}
