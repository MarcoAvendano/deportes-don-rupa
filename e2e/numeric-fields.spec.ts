import { expect, test, type Locator } from "@playwright/test";
import { loginAs, seedStock, signIn, createTestUser, type Client } from "./support";

let admin: Client;

test.beforeAll(async () => {
  admin = await signIn((await createTestUser("admin")).email);
});

/** Types over the field key by key, as a person would. */
async function type(field: Locator, text: string) {
  await field.fill("");
  await field.pressSequentially(text);
}

async function expectUnits(field: Locator) {
  await type(field, "a1-b2.e$");
  await expect(field).toHaveValue("12");
  // Refused as a whole: never turned into 15.
  await field.fill("1.5");
  await expect(field).toHaveValue("12");
}

async function expectAmount(field: Locator) {
  await type(field, "a1-2.5x079");
  await expect(field).toHaveValue("12.50");
  await field.fill("1e3");
  await expect(field).toHaveValue("12.50");
}

test("product prices, costs and initial stock only take numbers", async ({ page }) => {
  await loginAs(page, "admin");
  await page.goto("/products/new");
  await page.waitForLoadState("networkidle");
  await expectAmount(page.getByLabel("Precio (IVA incluido)"));
  await expectAmount(page.getByLabel("Costo"));
  await expectUnits(page.getByLabel("Existencias iniciales"));
});

test("a refused key leaves the cursor where it was", async ({ page }) => {
  await loginAs(page, "admin");
  await page.goto("/products/new");
  await page.waitForLoadState("networkidle");
  const stock = page.getByLabel("Existencias iniciales");
  await type(stock, "123");
  await stock.press("Home");
  await stock.press("ArrowRight");
  await stock.press("x");
  await stock.press("9");
  await expect(stock).toHaveValue("1923");
});

test("stock adjustments only take whole numbers", async ({ page }) => {
  const item = await seedStock(admin, "NUM", 100, 5);
  await loginAs(page, "admin");
  await page.goto(`/inventory?q=${item.sku}`);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Ajustar" }).click();
  await expectUnits(page.getByLabel("Cantidad que entra"));
});

test("the point of sale and returns only take numbers", async ({ page }) => {
  const item = await seedStock(admin, "NUM", 1000, 20);
  await loginAs(page, "admin");
  await page.goto("/pos");
  await page.waitForLoadState("networkidle");
  const search = page.getByRole("searchbox", { name: "Buscar producto" });
  await search.fill(item.sku);
  await search.press("Enter");
  await expectUnits(page.getByLabel(`Cantidad de ${item.name}`));
  await expectAmount(page.getByRole("textbox", { name: `Descuento de ${item.name}` }));
  await page.getByRole("textbox", { name: `Descuento de ${item.name}` }).fill("");
  await expectAmount(page.getByRole("textbox", { name: "Descuento de la venta" }));
  await page.getByRole("textbox", { name: "Descuento de la venta" }).fill("");

  await page.getByRole("button", { name: "Cobrar" }).click();
  await expectAmount(page.getByLabel("Monto recibido"));
  await page.getByRole("button", { name: "Monto exacto" }).click();
  await page.getByRole("button", { name: "Confirmar venta" }).click();
  await expect(page.getByRole("heading", { name: /registrada/ })).toBeVisible();

  const { data } = await admin.from("sale_items").select("sale_id").eq("variant_id", item.variantId).single();
  await page.goto(`/sales/${data!.sale_id}`);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Devolver productos" }).click();
  await expectUnits(page.getByRole("textbox", { name: /^Unidades a devolver/ }));
});
