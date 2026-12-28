import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { pageRange } from "@/shared/lib/search";
import { createClient } from "@/shared/supabase/server";
import type { CurrentUser, SystemUserPage } from "./types";

type Session = CurrentUser & { mustChangePassword: boolean };

/** The active signed-in user, read once per request. */
export const getSession = cache(async (): Promise<Session | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims.sub;
  if (!id) return null;

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, email, full_name, role, is_active, must_change_password")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("Could not read the user profile", { cause: error });
  if (!profile?.is_active) return null;

  return {
    id: profile.id,
    email: profile.email,
    fullName: profile.full_name,
    role: profile.role,
    mustChangePassword: profile.must_change_password,
  };
});

/** Call it in every page, query and action that needs a signed-in user. */
export async function requireUser(): Promise<CurrentUser> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.mustChangePassword) redirect("/change-password");
  return { id: session.id, email: session.email, fullName: session.fullName, role: session.role };
}

export async function requireAdmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/pos");
  return user;
}

export async function listUsers({ page, pageSize }: { page: number; pageSize: number }): Promise<SystemUserPage> {
  await requireAdmin();
  const supabase = await createClient();
  const { from, to } = pageRange(page, pageSize);
  const { data, count, error } = await supabase
    .from("profiles")
    .select("id, email, full_name, role, is_active, must_change_password, created_at", { count: "exact" })
    .order("full_name")
    .order("id")
    .range(from, to);

  // A page past the end is an error or an empty result, depending on the offset.
  const pastTheEnd = page > 1 && (error?.code === "PGRST103" || data?.length === 0);
  if (pastTheEnd) return listUsers({ page: 1, pageSize });
  if (error) throw new Error("Could not list users", { cause: error });
  const users = data.map((row) => ({
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    isActive: row.is_active,
    mustChangePassword: row.must_change_password,
    createdAt: row.created_at,
  }));
  return { users, total: count ?? users.length, page };
}
