import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { createTestUser, db, levelOf, login, loginAs, seedStock, signIn, type Client } from "./support";

const exact = { exact: true };

let admin: Client;

test.beforeAll(async () => {
  admin = await signIn((await createTestUser("admin")).email);
});

/** Three units at $10.00 with $1.00 off the sale, sold by a new seller. */
async function sell(prefix: string) {
  const item = await seedStock(admin, prefix, 1000, 5);
  const seller = await createTestUser("seller");
  const id = randomUUID();
  const { data, error } = await (await signIn(seller.email)).rpc("checkout_sale", {
    payload: {
      id,
      customer_id: null,
      discount: { type: "amount", value: 100 },
      items: [{ variant_id: item.variantId, quantity: 3, discount: null }],
    },
    payment: { method: "cash", received_cents: 2900, reference: null },
    expected_total_cents: 2900,
  });
  expect(error).toBeNull();
  return { ...item, id, seller, number: (data as { number: number }).number };
}

async function returnsOf(saleId: string) {
  const { data, error } = await db
    .from("sale_returns")
    .select("kind, refund_cents, refund_method, reason")
    .eq("sale_id", saleId)
    .order("created_at");
  if (error) throw error;
  return data;
}

async function openReturn(page: Page) {
  await page.getByRole("button", { name: "Devolver productos" }).click();
  return page.getByRole("dialog", { name: "Devolver productos" });
}

test("an admin returns one unit, then voids the rest", async ({ page, browser }) => {
  const sale = await sell("RET");
  await loginAs(page, "admin");
  await page.goto(`/sales/${sale.id}`);
  await page.waitForLoadState("networkidle");

  const dialog = await openReturn(page);
  const submit = dialog.getByRole("button", { name: "Registrar devolución" });
  const units = dialog.getByRole("textbox", { name: `Unidades a devolver de ${sale.name}` });
  await expect(submit).toBeDisabled();
  await units.fill("4");
  await dialog.getByLabel("Motivo").fill("Talla equivocada");
  await expect(dialog.getByText("Máximo 3.")).toBeVisible();
  await expect(submit).toBeDisabled();
  await units.fill("1");
  // A third of $29.00, rounded down.
  await expect(dialog.getByRole("status")).toHaveText("Reembolso $9.66");
  await dialog.getByRole("radio", { name: "Transferencia" }).click();
  await submit.click();
  await expect(dialog).toBeHidden();

  expect(await returnsOf(sale.id)).toEqual([
    { kind: "return", refund_cents: 966, refund_method: "transfer", reason: "Talla equivocada" },
  ]);
  expect(await levelOf(sale.variantId)).toEqual({ on_hand: 3, reserved: 0 });
  await expect(page.getByText("Devueltas: 1 de 3")).toBeVisible();
  await expect(page.getByRole("main")).toContainText("$19.34");
  await expect(page.getByRole("region", { name: "Devoluciones" })).toContainText("Motivo: Talla equivocada");

  // What was returned cannot be returned again.
  const again = await openReturn(page);
  await again.getByRole("textbox", { name: /^Unidades a devolver/ }).fill("3");
  await expect(again.getByText("Máximo 2.")).toBeVisible();
  await expect(again.getByRole("button", { name: "Registrar devolución" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(again).toBeHidden();

  await page.goto(`/inventory/movements?variant=${sale.variantId}&type=return`);
  const movement = page.getByRole("row", { name: sale.sku });
  await expect(movement).toContainText("Talla equivocada");
  await movement.getByRole("link", { name: `Venta #${sale.number}` }).click();
  await expect(page.getByRole("heading", { name: `Venta #${sale.number}` })).toBeVisible();

  await page.goto(`/sales?q=${sale.number}`);
  const row = page.getByRole("row", { name: `#${sale.number}` });
  await expect(row).toContainText("Devolución parcial");
  await expect(row).toContainText("$29.00");
  await expect(row).toContainText("Neto $19.34");

  await row.getByRole("link", { name: `#${sale.number}` }).click();
  await page.getByRole("button", { name: "Anular venta" }).click();
  const confirmation = page.getByRole("alertdialog");
  await expect(confirmation).toContainText("Vuelven 2 unidades");
  await expect(confirmation).toContainText("$19.34");
  await confirmation.getByLabel("Motivo").fill("Compra cancelada");
  await confirmation.getByRole("button", { name: "Anular venta" }).click();
  await expect(confirmation).toBeHidden();

  const entries = await returnsOf(sale.id);
  expect(entries.map((entry) => [entry.kind, entry.refund_cents])).toEqual([
    ["return", 966],
    ["void", 1934],
  ]);
  expect(await levelOf(sale.variantId)).toEqual({ on_hand: 5, reserved: 0 });
  await expect(page.getByRole("button", { name: "Devolver productos" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Anular venta" })).toHaveCount(0);

  await page.goto(`/sales?status=voided&q=${sale.number}`);
  await expect(page.getByRole("row", { name: `#${sale.number}` })).toContainText("Anulada");
  await expect(page.getByRole("row", { name: `#${sale.number}` })).toContainText("Neto $0.00");

  await page.goto(`/sales/${sale.id}/receipt`);
  const ticket = page.getByRole("article", { name: "Ticket" });
  for (const text of ["ANULADA", "Reembolsado", "−$29.00", "TOTAL NETO", "$0.00"]) {
    await expect(ticket).toContainText(text);
  }

  // The seller sees their sale and its history, without the actions.
  const context = await browser.newContext();
  const other = await context.newPage();
  await login(other, sale.seller.email);
  await expect(other.getByRole("heading", { name: "Punto de venta" })).toBeVisible();
  await other.goto(`/sales/${sale.id}`);
  const history = other.getByRole("region", { name: "Devoluciones" });
  await expect(history).toContainText("Motivo: Talla equivocada");
  await expect(history).toContainText("Motivo: Compra cancelada");
  await expect(other.getByRole("button", { name: "Devolver productos" })).toHaveCount(0);
  await expect(other.getByRole("button", { name: "Anular venta" })).toHaveCount(0);
  await context.close();
});

test("a seller has no actions on a confirmed sale", async ({ page }) => {
  const sale = await sell("SEL");
  await login(page, sale.seller.email);
  await expect(page.getByRole("heading", { name: "Punto de venta" })).toBeVisible();
  await page.goto(`/sales/${sale.id}`);
  await expect(page.getByRole("heading", { name: `Venta #${sale.number}` })).toBeVisible();
  await expect(page.getByRole("link", { name: "Imprimir ticket" })).toBeVisible();
  for (const name of ["Devolver productos", "Anular venta"]) {
    await expect(page.getByRole("button", { name, ...exact })).toHaveCount(0);
  }
});

test("changing a return after a lost response is not taken for the first one", async ({ page }) => {
  const sale = await sell("LSE");
  await loginAs(page, "admin");
  await page.goto(`/sales/${sale.id}`);
  await page.waitForLoadState("networkidle");

  let lost = false;
  await page.route(`**/sales/${sale.id}`, async (route) => {
    if (lost || !route.request().headers()["next-action"]) return route.fallback();
    lost = true;
    await route.fetch();
    await route.abort();
  });
  const dialog = await openReturn(page);
  const units = dialog.getByRole("textbox", { name: /^Unidades a devolver/ });
  await units.fill("1");
  await dialog.getByLabel("Motivo").fill("Defecto");
  await dialog.getByRole("button", { name: "Registrar devolución" }).click();
  await expect(dialog.getByRole("alert")).toContainText("No hubo respuesta");
  await units.fill("2");
  await dialog.getByRole("button", { name: "Registrar devolución" }).click();
  await expect(dialog.getByRole("alert")).toContainText("La devolución anterior sí se registró");
  expect(await returnsOf(sale.id)).toHaveLength(1);
});

test("retrying a return after a lost response applies it once", async ({ page }) => {
  const sale = await sell("LST");
  await loginAs(page, "admin");
  await page.goto(`/sales/${sale.id}`);
  await page.waitForLoadState("networkidle");

  let lost = false;
  await page.route(`**/sales/${sale.id}`, async (route) => {
    if (lost || !route.request().headers()["next-action"]) return route.fallback();
    lost = true;
    // The server refunds, but the browser never hears about it.
    await route.fetch();
    await route.abort();
  });
  const dialog = await openReturn(page);
  const units = dialog.getByRole("textbox", { name: /^Unidades a devolver/ });
  await units.fill("1");
  await dialog.getByLabel("Motivo").fill("Defecto");
  await dialog.getByRole("button", { name: "Registrar devolución" }).click();
  await expect(dialog.getByRole("alert")).toContainText("No hubo respuesta");
  await expect(units).toHaveValue("1");
  await expect(dialog.getByLabel("Motivo")).toHaveValue("Defecto");
  await dialog.getByRole("button", { name: "Registrar devolución" }).click();
  await expect(dialog).toBeHidden();

  expect(await returnsOf(sale.id)).toHaveLength(1);
  expect(await levelOf(sale.variantId)).toEqual({ on_hand: 3, reserved: 0 });
});
