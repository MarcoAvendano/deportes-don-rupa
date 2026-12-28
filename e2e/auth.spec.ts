import { expect, test } from "@playwright/test";
import { createTestUser, db, login, loginAs, PASSWORD, unique } from "./support";

test("anonymous visitors are sent to the login page", async ({ page }) => {
  await page.goto("/users");
  await expect(page).toHaveURL(/\/login$/);
});

test("a wrong password shows an error and keeps the email", async ({ page }) => {
  await login(page, "nobody@donrupa.test", "wrong-password");
  await expect(page.getByText("Correo o contraseña incorrectos.")).toBeVisible();
  await expect(page.getByLabel("Correo")).toHaveValue("nobody@donrupa.test");
});

test("a temporary password must be changed before using the app", async ({ page }) => {
  const user = await createTestUser("admin", true);
  await login(page, user.email);
  await expect(page).toHaveURL(/\/change-password$/);
  await page.goto("/users");
  await expect(page).toHaveURL(/\/change-password$/);

  await page.getByLabel("Contraseña actual").fill(PASSWORD);
  await page.getByLabel("Contraseña nueva", { exact: true }).fill("brand-new-password");
  await page.getByLabel("Repite la contraseña nueva").fill("brand-new-password");
  await page.getByRole("button", { name: "Cambiar contraseña" }).click();
  await expect(page.getByRole("heading", { name: "Punto de venta" })).toBeVisible();
});

test("an administrator creates a seller, who cannot manage users", async ({ page, browser }) => {
  await loginAs(page, "admin");
  await page.goto("/users");
  await page.getByRole("button", { name: "Nuevo usuario" }).click();
  const email = `${unique("seller")}@donrupa.test`;
  await page.getByLabel("Nombre").fill("Vendedora Nueva");
  await page.getByLabel("Correo").fill(email);
  await page.getByLabel("Contraseña temporal").fill(PASSWORD);
  await page.getByRole("button", { name: "Crear usuario" }).click();
  await expect(page.getByRole("cell", { name: email })).toBeVisible();
  const { data } = await db.from("profiles").select("role, must_change_password").eq("email", email).single();
  expect(data).toEqual({ role: "seller", must_change_password: true });

  const sellerPage = await (await browser.newContext()).newPage();
  await loginAs(sellerPage, "seller");
  await expect(sellerPage.getByRole("link", { name: "Usuarios" })).toBeHidden();
  await sellerPage.goto("/users");
  await expect(sellerPage).toHaveURL(/\/pos$/);
});

test("deactivating a user ends their access at once", async ({ page }) => {
  const user = await loginAs(page, "seller");
  await db.from("profiles").update({ is_active: false }).eq("id", user.id);
  await page.reload();
  await expect(page).toHaveURL(/\/login$/);
});
