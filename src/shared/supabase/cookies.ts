import type { CookieOptionsWithName } from "@supabase/ssr";

/** Only the server talks to Supabase with a session, so scripts never see it. */
export const sessionCookieOptions: CookieOptionsWithName = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
};
