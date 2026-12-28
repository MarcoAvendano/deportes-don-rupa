import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { createTestUser, db, levelOf, login, loginAs, seedStock, signIn, unique, type Client } from "./support";

const exact = { exact: true };

let admin: Client;

test.beforeAll(async () => {
  admin = await signIn((await createTestUser("admin")).email);
});

const search = (page: Page) => page.getByRole("searchbox", { name: "Buscar producto" });
const cart = (page: Page) => page.getByRole("list", { name: "Carrito" });
const totals = (page: Page) => page.getByRole("region", { name: "Totales" });
const card = (page: Page, sku: string) =>
  page.getByRole("list", { name: "Productos" }).getByRole("button", { name: new RegExp(sku) });

async function addProduct(page: Page, sku: string) {
  await search(page).fill(sku);
  await card(page, sku).click();
}

async function openPayment(page: Page) {
  await page.getByRole("button", { name: "Cobrar" }).click();
  return page.getByRole("dialog", { name: "Cobrar" });
}

async function payExactCash(page: Page) {
  const dialog = await openPayment(page);
  await dialog.getByRole("button", { name: "Monto exacto" }).click();
  await dialog.getByRole("button", { name: "Confirmar venta" }).click();
}

/** The success screen; returns the sale number. */
async function soldNumber(page: Page) {
  const heading = page.getByRole("heading", { name: /^Venta #\d+ registrada$/ });
  await expect(heading).toBeVisible();
  return Number((await heading.textContent())!.match(/\d+/)![0]);
}

async function saleByNumber(number: number) {
  const { data, error } = await db.from("sales").select("*").eq("number", number).single();
  if (error) throw error;
  return data;
}

/** The only sale of a variant. */
async function saleOf(variantId: string) {
  const { data, error } = await db.from("sale_items").select("sales(*)").eq("variant_id", variantId).single();
  if (error) throw error;
  return data.sales;
}

test("a cash sale with discounts gives change, lowers the stock and prints its number", async ({ page }) => {
  const shoe = await seedStock(admin, "CASH", 1000, 5);
  await loginAs(page, "seller");
  await expect(search(page)).toBeFocused();

  await addProduct(page, shoe.sku);
  await card(page, shoe.sku).click();
  await expect(page.getByLabel(`Cantidad de ${shoe.name}`)).toHaveValue("2");
  await page.getByRole("textbox", { name: `Descuento de ${shoe.name}`, ...exact }).fill("1");
  await page.getByRole("group", { name: "Tipo de descuento de la venta" }).getByRole("button", { name: "En porcentaje" }).click();
  await page.getByLabel("Descuento de la venta", exact).fill("10");
  await expect(totals(page)).toContainText("$17.10");

  const dialog = await openPayment(page);
  const confirm = dialog.getByRole("button", { name: "Confirmar venta" });
  await dialog.getByLabel("Monto recibido").fill("17");
  await expect(dialog.getByRole("status")).toHaveText("Falta $0.10");
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel("Monto recibido").fill("20");
  await expect(dialog.getByRole("status")).toHaveText("Cambio $2.90");
  await confirm.click();

  const number = await soldNumber(page);
  await expect(page.getByText("$2.90")).toBeVisible();
  expect(await levelOf(shoe.variantId)).toEqual({ on_hand: 3, reserved: 0 });
  expect(await saleByNumber(number)).toMatchObject({
    status: "confirmed",
    customer_id: null,
    subtotal_cents: 1900,
    total_cents: 1710,
    received_cents: 2000,
    change_cents: 290,
  });

  const popup = page.waitForEvent("popup");
  await page.getByRole("link", { name: "Imprimir ticket" }).click();
  const ticket = await popup;
  const receipt = ticket.getByRole("article", { name: "Ticket" });
  for (const text of [`#${number}`, "Consumidor final", "2 × $10.00", "$17.10", "$2.90", "Precios incluyen IVA", "Documento sin validez tributaria"]) {
    await expect(receipt).toContainText(text);
  }
  await expect(ticket.getByRole("button", { name: "Imprimir" })).toBeVisible();
  await expect(ticket.getByRole("link", { name: "Punto de venta" })).toHaveCount(0);
  await ticket.emulateMedia({ media: "print" });
  await expect(ticket.getByRole("button", { name: "Imprimir" })).toBeHidden();
  // The paper is measured once the page is interactive.
  await ticket.waitForFunction(() => {
    const rule = [...document.querySelectorAll("style")].find((style) => style.textContent!.includes("@page"));
    return rule && !rule.textContent!.includes("297mm");
  });
  // One page as wide as the roll and as long as the ticket.
  const pdf = (await ticket.pdf({ preferCSSPageSize: true })).toString("latin1");
  const pages = [...pdf.matchAll(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/g)];
  expect(pages).toHaveLength(1);
  const [width, height] = pages[0].slice(1).map((points) => (Number(points) / 72) * 25.4);
  expect(Math.round(width)).toBe(80);
  const ticketHeight = ((await receipt.boundingBox())!.height / 96) * 25.4;
  expect(Math.abs(height - ticketHeight)).toBeLessThan(5);
  await ticket.close();

  // Coming back must show a new sale, not the old cart.
  await page.getByRole("link", { name: "Ventas", ...exact }).click();
  await expect(page.getByRole("row", { name: `#${number}` })).toContainText("$17.10");
  await page.getByRole("link", { name: "Punto de venta", ...exact }).click();
  await expect(page.getByText("El carrito está vacío.")).toBeVisible();
  await addProduct(page, shoe.sku);
  await payExactCash(page);
  expect(await soldNumber(page)).not.toBe(number);
  expect(await levelOf(shoe.variantId)).toEqual({ on_hand: 2, reserved: 0 });
});

test("a transfer to a customer created at the counter", async ({ page }) => {
  const item = await seedStock(admin, "TRF", 250, 3);
  await loginAs(page, "seller");
  await addProduct(page, item.sku);

  const identification = unique("ID");
  await page.getByRole("button", { name: "Cambiar cliente" }).click();
  await page.getByRole("button", { name: "Nuevo cliente" }).click();
  const form = page.getByRole("dialog", { name: "Nuevo cliente" });
  await form.getByLabel("Nombre").fill("Lucía Andrade");
  await form.getByLabel("Identificación").fill(identification);
  await form.getByLabel("Dirección").fill("Av. Central");
  await form.getByRole("button", { name: "Crear cliente" }).click();
  await expect(form).toBeHidden();
  await expect(page.getByText("Lucía Andrade")).toBeVisible();
  await expect(cart(page).getByRole("listitem")).toHaveCount(1);

  const dialog = await openPayment(page);
  await dialog.getByRole("radio", { name: "Transferencia" }).click();
  await dialog.getByLabel("Referencia").fill("BANCO-123");
  await dialog.getByRole("button", { name: "Confirmar venta" }).click();
  const number = await soldNumber(page);
  expect(await saleByNumber(number)).toMatchObject({
    payment_method: "transfer",
    transfer_reference: "BANCO-123",
    received_cents: null,
    customer_name: "Lucía Andrade",
    customer_identification: identification,
  });

  await page.getByRole("button", { name: "Nueva venta" }).click();
  await expect(page.getByText("Consumidor final")).toBeVisible();
  await expect(page.getByText("El carrito está vacío.")).toBeVisible();
});

test("a saved draft reserves, is resumed from the sales list and checks out", async ({ page }) => {
  const item = await seedStock(admin, "DRF", 400, 2);
  await loginAs(page, "seller");
  await addProduct(page, item.sku);
  await card(page, item.sku).click();
  await page.getByRole("button", { name: "Guardar borrador" }).click();
  await expect(page.getByText("Borrador guardado.", exact)).toBeVisible();
  await expect(page.getByText("El carrito está vacío.")).toBeVisible();
  expect(await levelOf(item.variantId)).toEqual({ on_hand: 2, reserved: 2 });
  // Nothing is left for a new sale.
  await search(page).fill(item.sku);
  await expect(card(page, item.sku)).toBeDisabled();

  await page.getByRole("link", { name: "Ventas", ...exact }).click();
  await page.getByRole("link", { name: "Borradores" }).click();
  await expect(page).toHaveURL(/status=draft/);
  const row = page.getByRole("table").getByRole("row").nth(1);
  await expect(row).toContainText("Hace");
  await row.getByRole("link", { name: "Continuar" }).click();

  await expect(page).toHaveURL(/\/pos\?draft=/);
  await expect(page.getByLabel(`Cantidad de ${item.name}`)).toHaveValue("2");
  await expect(page.getByRole("button", { name: `Agregar una unidad de ${item.name}` })).toBeDisabled();

  // Editing and saving it again leaves a clean point of sale; resuming shows the change.
  await page.getByRole("button", { name: `Quitar una unidad de ${item.name}` }).click();
  await page.getByRole("button", { name: "Guardar borrador" }).click();
  await expect(page).toHaveURL(/\/pos$/);
  await expect(page.getByText("El carrito está vacío.")).toBeVisible();
  expect(await levelOf(item.variantId)).toEqual({ on_hand: 2, reserved: 1 });
  await page.getByRole("link", { name: "Ventas", ...exact }).click();
  await page.getByRole("link", { name: "Continuar" }).click();
  await expect(page.getByLabel(`Cantidad de ${item.name}`)).toHaveValue("1");
  await page.getByRole("button", { name: `Agregar una unidad de ${item.name}` }).click();
  await payExactCash(page);
  const number = await soldNumber(page);
  expect(await levelOf(item.variantId)).toEqual({ on_hand: 0, reserved: 0 });
  expect(await saleByNumber(number)).toMatchObject({ total_cents: 800, status: "confirmed" });
});

test("cancelling a draft releases its units", async ({ page }) => {
  const item = await seedStock(admin, "CNL", 100, 4);
  await loginAs(page, "seller");
  await addProduct(page, item.sku);
  await page.getByRole("button", { name: "Guardar borrador" }).click();
  await expect(page.getByText("Borrador guardado.", exact)).toBeVisible();
  expect(await levelOf(item.variantId)).toEqual({ on_hand: 4, reserved: 1 });

  await page.getByRole("link", { name: "Ventas", ...exact }).click();
  await page.getByRole("button", { name: "Cancelar borrador" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancelar borrador" }).click();
  await expect(page.getByRole("row").nth(1)).toContainText("Cancelada");
  await expect(page.getByRole("link", { name: "Continuar" })).toHaveCount(0);
  expect(await levelOf(item.variantId)).toEqual({ on_hand: 4, reserved: 0 });
});

test("insufficient cash cannot be confirmed", async ({ page }) => {
  const item = await seedStock(admin, "LOW", 1000, 1);
  await loginAs(page, "seller");
  await addProduct(page, item.sku);
  const dialog = await openPayment(page);
  const confirm = dialog.getByRole("button", { name: "Confirmar venta" });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel("Monto recibido").fill("9.99");
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel("Monto recibido").press("Enter");
  await expect(dialog).toBeVisible();
  expect(await levelOf(item.variantId)).toEqual({ on_hand: 1, reserved: 0 });
});

test("another seller cannot open the sale or its ticket", async ({ page, browser }) => {
  const item = await seedStock(admin, "PRV", 100, 1);
  await loginAs(page, "seller");
  await addProduct(page, item.sku);
  await payExactCash(page);
  const number = await soldNumber(page);
  const { id } = await saleByNumber(number);

  await page.getByRole("link", { name: "Ventas", ...exact }).click();
  await page.getByRole("link", { name: `#${number}` }).click();
  await expect(page.getByRole("heading", { name: `Venta #${number}` })).toBeVisible();

  const context = await browser.newContext();
  const other = await context.newPage();
  await login(other, (await createTestUser("seller")).email);
  await expect(other.getByRole("heading", { name: "Punto de venta" })).toBeVisible();
  for (const path of [`/sales/${id}`, `/sales/${id}/receipt`]) {
    await other.goto(path);
    await expect(other.getByText("This page could not be found.")).toBeVisible();
    await expect(other.getByText(item.name)).toHaveCount(0);
  }
  await other.goto(`/sales?q=${number}`);
  await expect(other.getByText("No hay ventas que coincidan con la búsqueda.")).toBeVisible();
  await context.close();
});

test("a scanner adds the exact SKU and clears the box", async ({ page }) => {
  const item = await seedStock(admin, "SCAN", 100, 2);
  // A longer SKU that also matches the term.
  const other = await db.from("product_variants").select("product_id").eq("id", item.variantId).single();
  await db
    .from("product_variants")
    .insert({ product_id: other.data!.product_id, sku: `${item.sku}0`, name: "Otra", price_cents: 5, position: 2 });
  await loginAs(page, "seller");

  for (const quantity of ["1", "2"]) {
    await search(page).pressSequentially(item.sku.toLowerCase());
    await search(page).press("Enter");
    await expect(page.getByLabel(`Cantidad de ${item.name}`)).toHaveValue(quantity);
    await expect(search(page)).toHaveValue("");
    await expect(search(page)).toBeFocused();
  }
  await expect(cart(page).getByRole("listitem")).toHaveCount(1);
});

test("a price or stock change keeps the cart and explains it", async ({ page }) => {
  const item = await seedStock(admin, "CHG", 1000, 3);
  await loginAs(page, "seller");
  await addProduct(page, item.sku);
  await card(page, item.sku).click();
  await db.from("product_variants").update({ price_cents: 1500 }).eq("id", item.variantId);

  await payExactCash(page);
  await expect(page.getByRole("main").getByRole("alert")).toContainText("El total cambió: ahora es $30.00");
  await expect(totals(page)).toContainText("$30.00");

  const { error } = await admin.rpc("adjust_stock", {
    p_variant_id: item.variantId,
    p_mode: "count",
    p_quantity: 1,
    p_reason: "Conteo",
    p_request_id: randomUUID(),
  });
  expect(error).toBeNull();
  await payExactCash(page);
  await expect(page.getByRole("main").getByRole("alert")).toContainText("disponibles, 1");
  await expect(cart(page)).toContainText("Solo hay 1 disponible");
  await expect(page.getByRole("button", { name: "Cobrar" })).toBeDisabled();
  await page.getByRole("button", { name: `Quitar una unidad de ${item.name}` }).click();
  await payExactCash(page);
  await soldNumber(page);
  expect(await levelOf(item.variantId)).toEqual({ on_hand: 0, reserved: 0 });
});

test("retrying after a lost response does not sell twice", async ({ page }) => {
  const item = await seedStock(admin, "RTY", 100, 3);
  await loginAs(page, "seller");
  await addProduct(page, item.sku);

  let lost = false;
  await page.route("**/pos", async (route) => {
    if (lost || !route.request().headers()["next-action"] || !route.request().postData()?.includes("received_cents")) {
      return route.fallback();
    }
    lost = true;
    // The server sells, but the browser never hears about it.
    await route.fetch();
    await route.abort();
  });
  await payExactCash(page);
  const dialog = page.getByRole("dialog", { name: "Cobrar" });
  await expect(dialog.getByRole("alert")).toContainText("No hubo respuesta");
  // The dialog hides the page from the accessibility tree, so the cart is found by label.
  await expect(page.getByLabel(`Cantidad de ${item.name}`)).toHaveValue("1");
  await dialog.getByRole("button", { name: "Confirmar venta" }).click();

  const number = await soldNumber(page);
  expect((await saleOf(item.variantId)).number).toBe(number);
  expect(await levelOf(item.variantId)).toEqual({ on_hand: 2, reserved: 0 });
});

test("changing the cart after a lost response never passes for the sale already made", async ({ page }) => {
  const item = await seedStock(admin, "EDT", 100, 5);
  await loginAs(page, "seller");
  await addProduct(page, item.sku);

  let lost = false;
  await page.route("**/pos", async (route) => {
    if (lost || !route.request().headers()["next-action"] || !route.request().postData()?.includes("received_cents")) {
      return route.fallback();
    }
    lost = true;
    await route.fetch();
    await route.abort();
  });
  await payExactCash(page);
  await expect(page.getByRole("dialog", { name: "Cobrar" }).getByRole("alert")).toContainText("No hubo respuesta");
  await page.keyboard.press("Escape");
  await page.getByLabel(`Cantidad de ${item.name}`).fill("3");
  await payExactCash(page);

  const { number } = await saleOf(item.variantId);
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toContainText(`ya se registró como venta #${number}`);
  await expect(page.getByLabel(`Cantidad de ${item.name}`)).toHaveValue("3");
  expect(await levelOf(item.variantId)).toEqual({ on_hand: 4, reserved: 0 });

  // Saving it as a draft is not an answer either.
  await page.getByRole("button", { name: "Guardar borrador" }).click();
  await expect(alert).toContainText(`ya se registró como venta #${number}`);
  await expect(alert.getByRole("link", { name: "Ver la venta" })).toBeVisible();
  await alert.getByRole("button", { name: "Empezar una venta nueva" }).click();
  await addProduct(page, item.sku);
  await payExactCash(page);
  await expect(page.getByRole("heading", { name: /registrada/ })).toBeVisible();
  expect(await levelOf(item.variantId)).toEqual({ on_hand: 3, reserved: 0 });
});

test("the retry still works when the lost sale took the last units", async ({ page }) => {
  const item = await seedStock(admin, "LAS", 100, 1);
  await loginAs(page, "seller");
  await addProduct(page, item.sku);
  let lost = false;
  await page.route("**/pos", async (route) => {
    if (lost || !route.request().headers()["next-action"] || !route.request().postData()?.includes("received_cents")) {
      return route.fallback();
    }
    lost = true;
    await route.fetch();
    await route.abort();
  });
  await payExactCash(page);
  await expect(page.getByRole("dialog", { name: "Cobrar" }).getByRole("alert")).toContainText("No hubo respuesta");
  await page.keyboard.press("Escape");
  // Coming back refreshes the stock, now at zero.
  await page.getByRole("link", { name: "Ventas", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Ventas", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Punto de venta" }).click();
  await expect(cart(page)).toContainText("Ya no quedan unidades");
  await payExactCash(page);
  expect(await soldNumber(page)).toBe((await saleOf(item.variantId)).number);
});

test("nothing can be added while a draft is being saved", async ({ page }) => {
  const item = await seedStock(admin, "SLW", 100, 5);
  await loginAs(page, "seller");
  await addProduct(page, item.sku);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/pos", async (route) => {
    if (route.request().postData()?.includes("customer_id")) await held;
    await route.fallback();
  });
  await page.getByRole("button", { name: "Guardar borrador" }).click();
  await expect(page.locator("[inert]").getByLabel(`Cantidad de ${item.name}`)).toBeVisible();
  release();
  await expect(page.getByText("Borrador guardado.")).toBeVisible();
  const { data } = await db.from("sale_items").select("quantity").eq("variant_id", item.variantId).single();
  expect(data).toEqual({ quantity: 1 });
});

test("the point of sale works on a phone", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  await page.setViewportSize({ width: 390, height: 844 });
  const item = await seedStock(admin, "PHN", 100, 30);
  await loginAs(page, "seller");
  await page.goto("/pos");
  await page.waitForLoadState("networkidle");

  await addProduct(page, item.sku);
  await expect(page.getByRole("button", { name: "Cobrar" })).toBeInViewport();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(totals(page)).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
  for (const path of ["/sales", "/pos"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
  }
  expect(errors.filter((text) => /hydrat/i.test(text))).toEqual([]);
});

test("the movement history names the sale", async ({ page }) => {
  const item = await seedStock(admin, "MOV", 100, 2);
  const id = randomUUID();
  const { data, error } = await admin.rpc("checkout_sale", {
    payload: { id, customer_id: null, discount: null, items: [{ variant_id: item.variantId, quantity: 1 }] },
    payment: { method: "transfer", received_cents: null, reference: null },
    expected_total_cents: 100,
  });
  expect(error).toBeNull();
  const { number } = data as { number: number };

  await loginAs(page, "admin");
  await page.goto(`/inventory/movements?variant=${item.variantId}&type=sale`);
  await page.getByRole("row", { name: item.sku }).getByRole("link", { name: `Venta #${number}` }).click();
  await expect(page.getByRole("heading", { name: `Venta #${number}` })).toBeVisible();
});
