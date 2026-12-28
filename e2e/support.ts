import { randomUUID } from "node:crypto";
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

/** A client signed in like the app does, so RLS and the sale rules apply. */
export async function signIn(email: string) {
  const client = createClient<Database>(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "", {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw error;
  return client;
}

export type Client = Awaited<ReturnType<typeof signIn>>;

/** A product with its default variant and `stock` units, added by `admin` through `adjust_stock`. */
export async function seedStock(admin: Client, prefix: string, priceCents: number, stock: number) {
  const sku = unique(prefix).toUpperCase();
  const name = `Producto ${sku}`;
  const product = await db.from("products").insert({ name, sku }).select("id").single();
  if (product.error) throw product.error;
  const variant = await db
    .from("product_variants")
    .insert({ product_id: product.data.id, sku, name: "Única", price_cents: priceCents, position: 1 })
    .select("id")
    .single();
  if (variant.error) throw variant.error;
  if (stock > 0) {
    const { error } = await admin.rpc("adjust_stock", {
      p_variant_id: variant.data.id,
      p_mode: "increase",
      p_quantity: stock,
      p_reason: "Inicial",
      p_request_id: randomUUID(),
    });
    if (error) throw error;
  }
  return { sku, name, variantId: variant.data.id };
}

export async function levelOf(variantId: string) {
  const { data, error } = await db
    .from("inventory_levels")
    .select("on_hand, reserved")
    .eq("variant_id", variantId)
    .single();
  if (error) throw error;
  return data;
}

export async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Correo").fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Ingresar" }).click();
}

export async function loginAs(page: Page, role: "admin" | "seller") {
  const user = await createTestUser(role);
  await login(page, user.email);
  await expect(page.getByRole("heading", { name: "Punto de venta" })).toBeVisible();
  return user;
}

/** Opens the page of the users list that shows this user. */
export async function openUserPage(page: Page, email: string) {
  const { data, error } = await db.from("profiles").select("full_name, id").eq("email", email).single();
  if (error) throw error;
  const size = 50;
  for (let number = 1; ; number++) {
    const from = (number - 1) * size;
    const rows = await db.from("profiles").select("id").order("full_name").order("id").range(from, from + size - 1);
    if (!rows.data?.length) throw new Error(`User not listed: ${email}`);
    if (rows.data.some((row) => row.id === data.id)) {
      await page.goto(`/users?size=${size}&page=${number}`);
      return;
    }
  }
}
