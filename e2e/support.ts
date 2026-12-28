import { createClient } from "@supabase/supabase-js";
import { expect, type Page } from "@playwright/test";
import type { Database } from "../src/shared/supabase/database.types";

export const PASSWORD = "e2e-password-1";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
if (!["127.0.0.1", "localhost"].includes(new URL(url || "http://missing").hostname)) {
  throw new Error("End-to-end tests write data: they only run against a local Supabase.");
}

export const db = createClient<Database>(url, process.env.SUPABASE_SECRET_KEY ?? "", {
  auth: { persistSession: false, autoRefreshToken: false },
});

export const unique = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;

export async function createTestUser(role: "admin" | "seller", mustChangePassword = false) {
  const email = `${unique(`e2e-${role}`)}@donrupa.test`;
  const { data, error } = await db.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  if (error) throw error;
  const { error: profileError } = await db.from("profiles").insert({
    id: data.user.id,
    email,
    full_name: email.split("@")[0],
    role,
    must_change_password: mustChangePassword,
  });
  if (profileError) throw profileError;
  return { id: data.user.id, email };
}

export async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Correo").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  await page.getByRole("button", { name: "Ingresar" }).click();
}

export async function loginAs(page: Page, role: "admin" | "seller") {
  const user = await createTestUser(role);
  await login(page, user.email);
  await expect(page.getByRole("heading", { name: "Punto de venta" })).toBeVisible();
  return user;
}
