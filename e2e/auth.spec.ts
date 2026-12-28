import { expect, test, type Page } from "@playwright/test";
import { createTestUser, db, login, loginAs, openUserPage, PASSWORD, unique } from "./support";

test("anonymous visitors are sent to the login page", async ({ page }) => {
  await page.goto("/users");
  await expect(page).toHaveURL(/\/login$/);
});

test("a wrong password shows an error and keeps the email", async ({ page }) => {
  await login(page, "nobody@donrupa.test", "wrong-password");
  await expect(page.getByText("Correo o contraseña incorrectos.")).toBeVisible();
  await expect(page.getByLabel("Correo")).toHaveValue("nobody@donrupa.test");
});

async function changePassword(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Contraseña actual").fill(PASSWORD);
  await page.getByLabel("Contraseña nueva", { exact: true }).fill("brand-new-password");
  await page.getByLabel("Repite la contraseña nueva").fill("brand-new-password");
  await page.getByRole("button", { name: "Cambiar contraseña" }).click();
  await expect(page.getByText("Contraseña actualizada")).toBeVisible();
  // Not just on the way: it once came back to the password form.
  await page.waitForTimeout(1500);
  await expect(page).toHaveURL(/\/pos$/);
  await expect(page.getByRole("heading", { name: "Punto de venta" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Cambiar contraseña" })).toBeHidden();
  await expect(page.getByRole("link", { name: "Ventas" })).toBeVisible();
}

test("after the first login and password change the user lands on the point of sale", async ({ page }) => {
  const user = await createTestUser("seller", true);
  await login(page, user.email);
  await expect(page).toHaveURL(/\/change-password$/);
  await changePassword(page);
});

test("a temporary password must be changed before using the app", async ({ page }) => {
  const user = await createTestUser("admin", true);
  await login(page, user.email);
  await expect(page).toHaveURL(/\/change-password$/);
  await page.goto("/users");
  await expect(page).toHaveURL(/\/change-password$/);
  await changePassword(page);
  await page.getByRole("link", { name: "Usuarios" }).click();
  await expect(page.getByRole("heading", { name: "Usuarios" })).toBeVisible();
});

test("a user can also change the password later", async ({ page }) => {
  await loginAs(page, "seller");
  await page.getByRole("link", { name: "Cambiar contraseña" }).click();
  await expect(page).toHaveURL(/\/change-password$/);
  await changePassword(page);
  await page.getByRole("link", { name: "Cambiar contraseña" }).click();
  await expect(page.getByLabel("Contraseña actual")).toHaveValue("");
  await expect(page.getByLabel("Contraseña nueva", { exact: true })).toHaveValue("");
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
  await expect(page.getByRole("dialog")).toBeHidden();
  await openUserPage(page, email);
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

test("an administrator edits a user and resets the password", async ({ page, browser }) => {
  const seller = await createTestUser("seller");
  await loginAs(page, "admin");
  await openUserPage(page, seller.email);
  const row = page.getByRole("row", { name: seller.email });

  await row.getByRole("button", { name: "Editar" }).click();
  await page.getByLabel("Nombre").fill("Nombre Editado");
  await page.getByLabel("Rol").click();
  await page.getByRole("option", { name: "Administrador" }).click();
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  // The new name may belong to another page.
  await openUserPage(page, seller.email);
  await expect(row.getByRole("cell", { name: "Nombre Editado" })).toBeVisible();
  await expect(row.getByRole("cell", { name: "Administrador" })).toBeVisible();

  await row.getByRole("button", { name: "Restablecer contraseña" }).click();
  await page.getByLabel("Contraseña temporal").fill("temporary-pass-2");
  await page.getByRole("button", { name: "Restablecer", exact: true }).click();
  await expect(row.getByText("Contraseña temporal")).toBeVisible();

  const userPage = await (await browser.newContext()).newPage();
  await login(userPage, seller.email, "temporary-pass-2");
  await expect(userPage).toHaveURL(/\/change-password$/);
});

test("administrators cannot lock themselves out", async ({ page }) => {
  const admin = await loginAs(page, "admin");
  await openUserPage(page, admin.email);
  const row = page.getByRole("row", { name: admin.email });
  await expect(row.getByRole("button", { name: "Restablecer contraseña" })).toBeHidden();
  await row.getByRole("button", { name: "Editar" }).click();
  await expect(page.getByLabel("Nombre")).toBeVisible();
  await expect(page.getByLabel("Rol")).toBeHidden();
});

test("the users list is paginated", async ({ page }) => {
  await Promise.all(Array.from({ length: 6 }, () => createTestUser("seller")));
  await loginAs(page, "admin");
  await page.goto("/users?size=5");
  await expect(page.getByRole("row")).toHaveCount(6);
  const first = await page.getByRole("row").nth(1).textContent();
  await page.getByRole("link", { name: "Siguiente" }).click();
  await expect(page.getByText(/^Página 2 de \d+$/)).toBeVisible();
  await expect(page.getByRole("row")).toHaveCount(6);
  expect(await page.getByRole("row").nth(1).textContent()).not.toBe(first);
});

test("the password can be shown and hidden while typing it", async ({ page }) => {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  const password = page.getByLabel("Contraseña", { exact: true });
  await password.fill("mi-clave-secreta");
  await expect(password).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Mostrar contraseña" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await expect(password).toHaveValue("mi-clave-secreta");
  await page.getByRole("button", { name: "Ocultar contraseña" }).click();
  await expect(password).toHaveAttribute("type", "password");

  // The button never sends the form; and while it is sent, the password is hidden again.
  let requests = 0;
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/login", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    requests += 1;
    await held;
    await route.fallback();
  });
  await page.getByLabel("Correo").fill("nobody@donrupa.test");
  await page.getByRole("button", { name: "Mostrar contraseña" }).click();
  await page.waitForTimeout(300);
  expect(requests).toBe(0);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect.poll(() => requests).toBe(1);
  await expect(password).toHaveAttribute("type", "password");
  release();
  await expect(page.getByText("Correo o contraseña incorrectos.")).toBeVisible();
  await expect(password).toHaveAttribute("type", "text");
  await page.unroute("**/login");

  const seller = await createTestUser("seller");
  await loginAs(page, "admin");
  await openUserPage(page, seller.email);
  await page.getByRole("row", { name: seller.email }).getByRole("button", { name: "Restablecer contraseña" }).click();
  const temporary = page.getByLabel("Contraseña temporal");
  await temporary.fill("otra-temporal-1");
  await page.getByRole("button", { name: "Mostrar contraseña" }).click();
  await expect(temporary).toHaveAttribute("type", "text");
});
