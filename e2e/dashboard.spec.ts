import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { createTestUser, db, login, loginAs, signIn, unique, type Client } from "./support";

const exact = { exact: true };

let admin: Client;

test.beforeAll(async () => {
  admin = await signIn((await createTestUser("admin")).email);
});

type Variant = { size?: string; price: number; cost: number };

/** A product saved by an admin, with five units of each variant. */
async function createProduct(variants: Variant[]) {
  const sku = unique("DASH").toUpperCase();
  const name = `Producto ${sku}`;
  const sizes = variants.flatMap((variant) => variant.size ?? []);
  const { data, error } = await admin.rpc("save_product", {
    payload: {
      name,
      sku,
      description: "",
      status: "active",
      images: [],
      options: sizes.length ? [{ name: "Talla", values: sizes }] : [],
      variants: variants.map(({ size, price, cost }) => ({
        sku: size ? `${sku}-${size}` : sku,
        name: size ?? "Única",
        price_cents: price,
        cost_cents: cost,
        initial_stock: 5,
        status: "active",
        option_values: size ? [size] : [],
        images: [],
      })),
    },
  });
  expect(error).toBeNull();
  const { id } = data as { id: string };
  const rows = await db.from("product_variants").select("id, sku").eq("product_id", id).order("position");
  if (rows.error) throw rows.error;
  return { id, name, variantIds: rows.data.map((row) => row.id) };
}

type Line = { variant_id: string; quantity: number; discount: { type: "amount"; value: number } | null };

async function sell(items: Line[], total: number) {
  const id = randomUUID();
  const { data, error } = await admin.rpc("checkout_sale", {
    payload: { id, customer_id: null, discount: null, items },
    payment: { method: "cash", received_cents: total, reference: null },
    expected_total_cents: total,
  });
  expect(error).toBeNull();
  return { id, number: (data as { number: number }).number };
}

const money = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);

type RankedProduct = { id: string; name: string; sales_cents: number; variants: { sales_cents: number }[] };

/** What the database reports for today, to compare the page with: it also holds other sales. */
async function reportToday() {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Guayaquil" }).format(new Date());
  const args = { p_from: day, p_to: day, p_time_zone: "America/Guayaquil" };
  const [overview, products, leaks] = await Promise.all([
    admin.rpc("report_overview", args),
    admin.rpc("report_products", args),
    admin.rpc("report_leaks", args),
  ]);
  expect(overview.error ?? products.error ?? leaks.error).toBeNull();
  return {
    overview: overview.data as { current: { sales_cents: number; cost_cents: number } },
    products: products.data as Record<"best" | "worst", RankedProduct[]>,
    leaks: leaks.data as {
      discount_cents: number;
      below_cost_cents: number;
      below_cost: { sale_id: string; number: number }[];
    },
  };
}

const card = (page: Page, name: string) => page.getByRole("group", { name, exact: true });
const periods = (page: Page) => page.getByRole("navigation", { name: "Periodo" });

async function openDashboard(page: Page, query = "") {
  await loginAs(page, "admin");
  await page.goto(`/dashboard${query}`);
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await page.waitForLoadState("networkidle");
}

test("an admin reaches the dashboard from the menu and sees the sale just made", async ({ page }) => {
  const product = await createProduct([{ price: 11500, cost: 6900 }]);
  const sale = await sell([{ variant_id: product.variantIds[0], quantity: 1, discount: null }], 11500);

  await loginAs(page, "admin");
  await page.getByRole("link", { name: "Dashboard" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(page.getByText("Montos sin IVA (15%).")).toBeVisible();

  const first = page.getByRole("table", { name: "Últimas 5 ventas" }).locator("tbody tr").first();
  await expect(first.getByRole("link", { name: `#${sale.number}`, ...exact })).toHaveAttribute(
    "href",
    `/sales/${sale.id}`,
  );
  await expect(first).toContainText("Consumidor final");
  await expect(first).toContainText("$115.00");
  await expect(first).toContainText("$40.00");
  await expect(first).toContainText("40.0%");
  await expect(first).not.toContainText("Estimado");

  for (const name of ["Ventas netas", "Costo de lo vendido", "Ganancia bruta", "Margen", "Ticket promedio"]) {
    await expect(card(page, name)).toBeVisible();
  }
  await expect(page.getByRole("heading", { name: "Evolución" })).toBeVisible();
});

test("rankings show their variants and leaks link to the sale", async ({ page }) => {
  // Sold at a loss, so there is always something to rank and to report.
  const cost = 200;
  const product = await createProduct([
    { size: "S", price: 2, cost },
    { size: "M", price: 1, cost },
  ]);
  const [small, medium] = product.variantIds;
  await sell(
    [
      { variant_id: small, quantity: 2, discount: { type: "amount", value: 1 } },
      { variant_id: medium, quantity: 1, discount: null },
    ],
    4,
  );
  const report = await reportToday();
  await openDashboard(page, "?period=today");

  const { sales_cents: sales, cost_cents: costs } = report.overview.current;
  await expect(card(page, "Ventas netas")).toContainText(money(sales));
  await expect(card(page, "Ganancia bruta")).toContainText(money(sales - costs));
  await page.getByText("Ver datos en tabla").click();
  await expect(page.getByRole("table", { name: "Datos de la evolución" })).toContainText(money(sales));

  const position = report.products.worst.findIndex(({ variants }) => variants.length > 1);
  const ranked = report.products.worst[position];
  const worst = page.getByRole("list", { name: "Menor margen" }).locator(":scope > li").nth(position);
  await expect(worst.getByRole("link", { name: ranked.name })).toHaveAttribute("href", `/products/${ranked.id}`);
  await expect(worst).toContainText(money(ranked.sales_cents));
  await worst.getByText(`Ver ${ranked.variants.length} variantes`).click();
  for (const variant of ranked.variants) await expect(worst).toContainText(money(variant.sales_cents));
  await expect(page.getByRole("list", { name: "Mayor ganancia" }).locator(":scope > li").first()).toContainText(
    report.products.best[0].name,
  );

  await expect(card(page, "Descuentos")).toContainText(money(report.leaks.discount_cents));
  const below = card(page, "Ventas bajo el costo");
  await expect(below).toContainText(money(report.leaks.below_cost_cents));
  const [loss] = report.leaks.below_cost;
  await expect(below.getByRole("link", { name: `#${loss.number}` }).first()).toHaveAttribute(
    "href",
    `/sales/${loss.sale_id}`,
  );
});

test("a seller is sent to the point of sale and has no dashboard link", async ({ page }) => {
  const seller = await createTestUser("seller");
  await login(page, seller.email);
  await expect(page.getByRole("heading", { name: "Punto de venta" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Ventas", ...exact })).toBeVisible();
  await expect(page.getByRole("link", { name: "Dashboard" })).toHaveCount(0);

  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/pos$/);
  await expect(page.getByRole("heading", { name: "Dashboard" })).toHaveCount(0);
});

test("the period is chosen in the page and kept in the URL", async ({ page }) => {
  await openDashboard(page);
  const current = periods(page).locator("[aria-current]");
  await expect(current).toHaveText("30 días");
  await expect(card(page, "Margen")).toBeVisible();

  await periods(page).getByRole("link", { name: "7 días" }).click();
  await expect(page).toHaveURL(/period=7d/);
  await expect(current).toHaveText("7 días");

  await page.getByLabel("Desde").fill("2026-01-05");
  await page.getByLabel("Hasta").fill("2026-02-03");
  await page.getByRole("button", { name: "Aplicar" }).click();
  await expect(page).toHaveURL(/period=custom&from=2026-01-05&to=2026-02-03/);
  await expect(page.getByTestId("period-range")).toHaveText(/^5 ene\.? 2026 – 3 feb\.? 2026$/);
  await expect(current).toHaveCount(0);

  // A period from before the store existed has nothing to show.
  await page.goto("/dashboard?period=custom&from=1999-01-01&to=1999-01-31");
  await expect(card(page, "Margen")).toContainText("—");
  await expect(card(page, "Ventas netas")).toContainText("Sin datos previos");
  for (const message of [
    "No hay ventas en este periodo.",
    "Ningún producto dejó ganancia en este periodo.",
    "No hubo descuentos.",
    "No se vendió nada bajo el costo.",
  ]) {
    await expect(page.getByText(message)).toBeVisible();
  }

  // A reversed range is not used, and the page says so.
  await page.goto("/dashboard");
  await expect(page.getByText("El rango elegido no es válido")).toHaveCount(0);
  await page.getByLabel("Desde").fill("2026-02-03");
  await page.getByLabel("Hasta").fill("2026-01-05");
  await page.getByRole("button", { name: "Aplicar" }).click();
  await expect(page.getByText("El rango elegido no es válido")).toBeVisible();
  await expect(current).toHaveText("30 días");
  await expect(page.getByLabel("Desde")).not.toHaveValue("2026-02-03");
  await expect(page.getByTestId("period-range")).not.toContainText("5 ene");
});

test("the idle days and the period keep each other", async ({ page }) => {
  await createProduct([{ price: 11500, cost: 6900 }]);
  await openDashboard(page, "?period=7d");
  const idle = page.getByRole("combobox", { name: "Sin ventas en" });
  await expect(idle).toHaveText("30 días");
  await idle.click();
  await page.getByRole("option", { name: "60 días" }).click();
  await expect(page).toHaveURL(/period=7d&idle=60/);
  await expect(idle).toHaveText("60 días");

  await periods(page).getByRole("link", { name: "Hoy" }).click();
  await expect(page).toHaveURL(/period=today&idle=60/);
  await expect(idle).toHaveText("60 días");

  await page.getByRole("button", { name: "Aplicar" }).click();
  await expect(page).toHaveURL(/period=custom&idle=60&from=/);
});

test("nothing overflows on a phone", async ({ page }) => {
  const product = await createProduct([{ price: 11500, cost: 6900 }]);
  await sell([{ variant_id: product.variantIds[0], quantity: 1, discount: null }], 11500);
  await page.setViewportSize({ width: 390, height: 844 });
  await openDashboard(page);
  await expect(page.getByRole("heading", { name: "Capital en inventario" })).toBeVisible();
  await expect(page.getByRole("table", { name: "Últimas 5 ventas" })).toBeVisible();
  await page.getByText("Ver datos en tabla").click();

  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(390);
});
