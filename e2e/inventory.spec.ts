import { expect, test, type Page } from "@playwright/test";
import { db, loginAs, unique } from "./support";

const exact = { exact: true };

/** A product with its default variant, without going through the editor. */
async function seedVariant(prefix: string) {
  const sku = unique(prefix);
  const name = `Producto ${sku}`;
  const product = await db.from("products").insert({ name, sku }).select("id").single();
  expect(product.error).toBeNull();
  const variant = await db
    .from("product_variants")
    .insert({ product_id: product.data!.id, sku, name: "Única", price_cents: 100, position: 1 })
    .select("id")
    .single();
  expect(variant.error).toBeNull();
  return { sku, name, variantId: variant.data!.id };
}

async function levelOf(variantId: string) {
  const { data } = await db.from("inventory_levels").select("on_hand").eq("variant_id", variantId).single();
  return data!.on_hand;
}

async function movementsOf(variantId: string) {
  const { data } = await db.from("inventory_movements").select("quantity").eq("variant_id", variantId).order("id");
  return data!.map((movement) => movement.quantity);
}

async function findStock(page: Page, sku: string) {
  await page.getByRole("link", { name: "Inventario", ...exact }).click();
  await page.getByRole("searchbox", { name: "Buscar en el inventario" }).fill(sku);
  await expect(page.getByRole("row")).toHaveCount(2);
  return page.getByRole("row", { name: sku });
}

/** Cells: image, product, variant, SKU, on hand, reserved, available, actions. */
async function expectStock(page: Page, sku: string, onHand: number) {
  const cells = page.getByRole("row", { name: sku }).getByRole("cell");
  await expect(cells.nth(4)).toHaveText(String(onHand));
  await expect(cells.nth(6)).toHaveText(String(onHand));
}

async function adjust(page: Page, sku: string, mode: "Entrada" | "Salida" | "Conteo", quantity: string, reason: string) {
  await page.getByRole("row", { name: sku }).getByRole("button", { name: "Ajustar" }).click();
  const dialog = page.getByRole("dialog", { name: "Ajustar stock" });
  await dialog.getByRole("radio", { name: mode }).click();
  await dialog.getByRole("textbox", { name: /^Cantidad/ }).fill(quantity);
  await dialog.getByRole("textbox", { name: "Motivo" }).fill(reason);
  return dialog;
}

async function saveAdjustment(page: Page) {
  const dialog = page.getByRole("dialog", { name: "Ajustar stock" });
  await dialog.getByRole("button", { name: "Guardar ajuste" }).click();
  await expect(dialog).toBeHidden();
}

test("an admin adds stock and finds the movement with its reason and author", async ({ page }) => {
  const item = await seedVariant("ENT");
  const admin = await loginAs(page, "admin");
  const row = await findStock(page, item.sku);
  await expectStock(page, item.sku, 0);

  const dialog = await adjust(page, item.sku, "Entrada", "8", "Compra inicial");
  await expect(dialog.getByRole("status")).toHaveText("Existencias al guardar: 8");
  await saveAdjustment(page);
  await expectStock(page, item.sku, 8);

  await row.getByRole("link", { name: "Historial" }).click();
  await expect(page.getByRole("heading", { name: "Movimientos" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Movimientos", ...exact })).toHaveAttribute("data-active", "true");
  await expect(page.getByRole("link", { name: "Inventario", ...exact })).not.toHaveAttribute("data-active", "true");
  await expect(page.getByRole("row")).toHaveCount(2);
  const movement = page.getByRole("row", { name: item.sku });
  for (const text of ["Ajuste", "+8", "Compra inicial", admin.email.split("@")[0]]) {
    await expect(movement.getByRole("cell", { name: text, ...exact })).toBeVisible();
  }

  // The type filter keeps the variant, and the variant can be cleared.
  await page.getByRole("link", { name: "Venta", ...exact }).click();
  await expect(page.getByText("No hay movimientos que coincidan con los filtros.")).toBeVisible();
  await page.getByRole("link", { name: "Ver todas las variantes" }).click();
  await expect(page).toHaveURL(/\/inventory\/movements\?type=sale$/);
});

test("a decrease beyond what is available is explained and changes nothing", async ({ page }) => {
  const item = await seedVariant("SAL");
  await loginAs(page, "admin");
  await findStock(page, item.sku);
  await adjust(page, item.sku, "Entrada", "3", "Compra");
  await saveAdjustment(page);

  const dialog = await adjust(page, item.sku, "Salida", "4", "Merma");
  await dialog.getByRole("button", { name: "Guardar ajuste" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("No hay suficientes existencias: unidades disponibles, 3.");
  await expect(dialog.getByRole("textbox", { name: /^Cantidad/ })).toHaveAttribute("aria-invalid", "true");
  await expect(dialog.getByRole("textbox", { name: "Motivo" })).toHaveValue("Merma");
  expect(await levelOf(item.variantId)).toBe(3);
  expect(await movementsOf(item.variantId)).toEqual([3]);
});

test("a count sets the exact quantity and the empty filter follows it", async ({ page }) => {
  const item = await seedVariant("CNT");
  await loginAs(page, "admin");
  await findStock(page, item.sku);
  await adjust(page, item.sku, "Entrada", "10", "Compra");
  await saveAdjustment(page);
  await expectStock(page, item.sku, 10);

  await adjust(page, item.sku, "Conteo", "7", "Conteo mensual");
  await saveAdjustment(page);
  await expectStock(page, item.sku, 7);
  expect(await movementsOf(item.variantId)).toEqual([10, -3]);

  await page.getByRole("link", { name: "Sin existencias" }).click();
  await expect(page.getByText("No hay variantes que coincidan con la búsqueda.")).toBeVisible();
  await page.getByRole("link", { name: "Todos", ...exact }).click();
  await adjust(page, item.sku, "Conteo", "0", "Conteo final");
  await saveAdjustment(page);
  await page.getByRole("link", { name: "Sin existencias" }).click();
  await expectStock(page, item.sku, 0);
});

test("retrying an adjustment after a lost response applies it once", async ({ page }) => {
  const item = await seedVariant("RTY");
  await loginAs(page, "admin");
  await findStock(page, item.sku);

  let lost = false;
  await page.route("**/inventory**", async (route) => {
    if (lost || !route.request().headers()["next-action"]) return route.fallback();
    lost = true;
    // The server adjusts, but the browser never hears about it.
    await route.fetch();
    await route.abort();
  });
  const dialog = await adjust(page, item.sku, "Entrada", "4", "Compra");
  await dialog.getByRole("button", { name: "Guardar ajuste" }).click();
  await expect(dialog.getByRole("alert")).toContainText("No hubo respuesta");
  await expect(dialog.getByRole("textbox", { name: "Motivo" })).toHaveValue("Compra");
  await saveAdjustment(page);
  expect(await movementsOf(item.variantId)).toEqual([4]);

  // A new dialog is a new adjustment.
  await adjust(page, item.sku, "Entrada", "4", "Compra");
  await saveAdjustment(page);
  expect(await movementsOf(item.variantId)).toEqual([4, 4]);
});

test("changing an adjustment after a lost response is not taken for the first one", async ({ page }) => {
  const item = await seedVariant("EDT");
  await loginAs(page, "admin");
  await findStock(page, item.sku);

  let lost = false;
  await page.route("**/inventory**", async (route) => {
    if (lost || !route.request().headers()["next-action"]) return route.fallback();
    lost = true;
    await route.fetch();
    await route.abort();
  });
  const dialog = await adjust(page, item.sku, "Entrada", "4", "Compra");
  await dialog.getByRole("button", { name: "Guardar ajuste" }).click();
  await expect(dialog.getByRole("alert")).toContainText("No hubo respuesta");
  await dialog.getByLabel("Cantidad que entra").fill("6");
  await dialog.getByRole("button", { name: "Guardar ajuste" }).click();
  await expect(dialog.getByRole("alert")).toContainText("El ajuste anterior sí se guardó: quedaron 4 unidades");
  expect(await movementsOf(item.variantId)).toEqual([4]);
});

test("a seller cannot open the inventory", async ({ page }) => {
  await loginAs(page, "seller");
  await expect(page.getByRole("link", { name: "Inventario", ...exact })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Movimientos", ...exact })).toHaveCount(0);
  for (const path of ["/inventory", "/inventory/movements"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/pos$/);
  }
});

test("removing a variant with stock in the product editor is explained", async ({ page }) => {
  await loginAs(page, "admin");
  const sku = unique("STK").toUpperCase();
  const name = `Zapato ${sku}`;
  await page.getByRole("link", { name: "Productos" }).click();
  await page.getByRole("link", { name: "Nuevo producto" }).click();
  await page.getByRole("textbox", { name: "Nombre", ...exact }).fill(name);
  await page.getByRole("textbox", { name: "SKU", ...exact }).first().fill(sku);
  const single = page.getByRole("group", { name: "Variante única" });
  await single.getByLabel("Precio (IVA incluido)").fill("20");
  await single.getByLabel("Costo").fill("10");
  await page.getByRole("button", { name: "Agregar opción" }).click();
  await page.getByRole("textbox", { name: "Nombre de la opción" }).fill("Talla");
  await page.getByRole("textbox", { name: "Valores" }).pressSequentially("31,32,");
  await page.getByRole("button", { name: "Guardar producto" }).click();
  await expect(page).toHaveURL(/\/products\/[0-9a-f-]{36}$/);
  const editor = page.url();

  await findStock(page, `${sku}-31`);
  await adjust(page, `${sku}-31`, "Entrada", "2", "Compra");
  await saveAdjustment(page);

  await page.goto(editor);
  await page.getByRole("button", { name: "Quitar variante 31" }).click();
  await page.getByRole("button", { name: "Guardar producto" }).click();
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "La variante 31 tiene existencias o unidades reservadas. Ajusta el stock a cero" }),
  ).toBeVisible();
  const { data } = await db.from("product_variants").select("status").eq("sku", `${sku}-31`).single();
  expect(data?.status).toBe("active");
});

test("the inventory pages load on a phone without hydration errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await loginAs(page, "admin");

  // Full loads: the sidebar then streams in after its provider has hydrated.
  for (const path of ["/inventory", "/inventory/movements", "/inventory"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("button", { name: "Abrir menú" })).toBeVisible();
  }
  expect(errors.filter((text) => /hydrat/i.test(text))).toEqual([]);
});
