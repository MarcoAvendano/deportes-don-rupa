"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { failure, invalidInput, success, type ActionResult } from "@/shared/lib/action-result";
import { createAdminClient } from "@/shared/supabase/admin";
import { createClient } from "@/shared/supabase/server";
import { signInWithPassword } from "@/shared/supabase/sign-in";
import { getSession, requireAdmin } from "./queries";
import {
  changePasswordSchema,
  createUserSchema,
  loginSchema,
  resetPasswordSchema,
  updateUserSchema,
} from "./schemas";

const GENERIC_ERROR = "No se pudo completar la operación. Inténtalo de nuevo.";
const TOO_MANY_ATTEMPTS = "Demasiados intentos. Espera unos minutos.";

export async function login(formData: FormData): Promise<ActionResult> {
  const parsed = loginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalidInput(parsed.error);

  const { data, error } = await signInWithPassword(parsed.data);
  if (error) {
    if (error.status === 429) return failure(TOO_MANY_ATTEMPTS);
    if (error.code !== "invalid_credentials") console.error("login failed", error.code);
    return failure("Correo o contraseña incorrectos.");
  }

  const supabase = await createClient();
  const { error: sessionError } = await supabase.auth.setSession(data.session);
  if (sessionError) {
    console.error("login session failed", sessionError.code);
    return failure(GENERIC_ERROR);
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("is_active, must_change_password")
    .eq("id", data.user.id)
    .maybeSingle();
  if (profileError) {
    console.error("login profile read failed", profileError.code);
    await supabase.auth.signOut({ scope: "local" });
    return failure(GENERIC_ERROR);
  }
  if (!profile?.is_active) {
    await supabase.auth.signOut({ scope: "local" });
    // Same message as a wrong password: do not reveal which accounts exist.
    return failure("Correo o contraseña incorrectos.");
  }
  // Straight there: the browser would remember /pos as a page that redirects.
  redirect(profile.must_change_password ? "/change-password" : "/pos");
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}

export async function changePassword(formData: FormData): Promise<ActionResult> {
  const session = await getSession();
  if (!session) redirect("/login");

  const parsed = changePasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalidInput(parsed.error);

  const { error: signInError } = await signInWithPassword({
    email: session.email,
    password: parsed.data.current_password,
  });
  if (signInError) {
    if (signInError.code === "invalid_credentials") return failure("La contraseña actual no es correcta.");
    if (signInError.status === 429) return failure(TOO_MANY_ATTEMPTS);
    console.error("changePassword sign-in failed", signInError.code);
    return failure(GENERIC_ERROR);
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    console.error("changePassword failed", error.code);
    return failure(error.code === "weak_password" ? "La contraseña es demasiado débil." : GENERIC_ERROR);
  }

  const { error: profileError } = await createAdminClient()
    .from("profiles")
    .update({ must_change_password: false })
    .eq("id", session.id);
  if (profileError) {
    console.error("changePassword profile update failed", profileError.code);
    // The password did change, so a plain retry would reject the old one.
    return failure("Tu contraseña cambió, pero falta activar el acceso. Pide al administrador que la restablezca.");
  }
  // Forgets the pages visited before, which only redirected to this form.
  revalidatePath("/", "layout");
  return success();
}

export async function createUser(formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const parsed = createUserSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalidInput(parsed.error);
  const { email, password, full_name, role } = parsed.data;

  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) {
    if (error.code === "email_exists") return failure("Ya existe un usuario con ese correo.");
    console.error("createUser failed", error.code);
    return failure(GENERIC_ERROR);
  }

  const { error: profileError } = await admin
    .from("profiles")
    .insert({ id: data.user.id, email, full_name, role });
  if (profileError) {
    console.error("createUser profile insert failed", profileError.code);
    await admin.auth.admin.deleteUser(data.user.id);
    return failure(GENERIC_ERROR);
  }
  revalidatePath("/users");
  return success();
}

export async function updateUser(formData: FormData): Promise<ActionResult> {
  const currentUser = await requireAdmin();
  const parsed = updateUserSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalidInput(parsed.error);
  const { id, ...changes } = parsed.data;

  if (id === currentUser.id && (changes.role !== "admin" || !changes.is_active)) {
    return failure("No puedes quitarte el rol de administrador ni desactivarte.");
  }

  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").update(changes).eq("id", id).select("id");
  if (error) {
    if (error.message === "last_admin") return failure("Debe quedar al menos un administrador activo.");
    console.error("updateUser failed", error.code);
    return failure(GENERIC_ERROR);
  }
  if (data.length === 0) return failure("El usuario ya no existe.");
  revalidatePath("/", "layout");
  return success();
}

/** There is no email recovery, so an administrator hands out a temporary password. */
export async function resetPassword(formData: FormData): Promise<ActionResult> {
  const currentUser = await requireAdmin();
  const parsed = resetPasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalidInput(parsed.error);
  if (parsed.data.id === currentUser.id) return failure("Cambia tu contraseña desde tu propio menú.");

  const admin = createAdminClient();
  // The flag goes first: it blocks data access even if the next step fails.
  const { data, error } = await admin
    .from("profiles")
    .update({ must_change_password: true })
    .eq("id", parsed.data.id)
    .select("id");
  if (error || data.length === 0) return failure(GENERIC_ERROR);

  const { error: authError } = await admin.auth.admin.updateUserById(parsed.data.id, {
    password: parsed.data.password,
  });
  if (authError) {
    console.error("resetPassword failed", authError.code);
    return failure(GENERIC_ERROR);
  }
  revalidatePath("/users");
  return success();
}
