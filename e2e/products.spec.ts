import { expect, test, type Page } from "@playwright/test";
import { db, loginAs, unique } from "./support";

const exact = { exact: true };

async function openNewProduct(page: Page) {
  await page.getByRole("link", { name: "Productos" }).click();
  await page.getByRole("link", { name: "Nuevo producto" }).click();
  await expect(page.getByRole("heading", { name: "Nuevo producto" })).toBeVisible();
}

async function fillProduct(page: Page, name: string, sku: string) {
  await page.getByRole("textbox", { name: "Nombre", ...exact }).fill(name);
  await page.getByRole("textbox", { name: "SKU", ...exact }).first().fill(sku);
}

async function fillSingleVariant(page: Page) {
  const variant = page.getByRole("group", { name: "Variante única" });
  await variant.getByLabel("Precio (IVA incluido)").fill("25,50");
  await variant.getByLabel("Costo").fill("12");
}

async function save(page: Page, name: string) {
  await page.getByRole("button", { name: "Guardar producto" }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(page).toHaveURL(/\/products\/[0-9a-f-]{36}$/);
}

async function findInList(page: Page, sku: string) {
  await page.getByRole("link", { name: "Productos" }).click();
  await page.getByRole("searchbox", { name: "Buscar productos" }).fill(sku);
  await expect(page.getByRole("row")).toHaveCount(2);
  return page.getByRole("row", { name: sku });
}

async function variantsOf(sku: string) {
  const { data, error } = await db
    .from("products")
    .select("product_variants(name, sku, price_cents, position)")
    .eq("sku", sku)
    .order("position", { referencedTable: "product_variants" })
    .single();
  expect(error).toBeNull();
  return data!.product_variants;
}

test("an admin creates a product without options or image", async ({ page }) => {
  await loginAs(page, "admin");
  await openNewProduct(page);
  const sku = unique("BAL");
  const name = `Balón ${sku}`;
  await fillProduct(page, name, sku);
  await fillSingleVariant(page);
  await save(page, name);

  const row = await findInList(page, sku);
  await expect(row.getByRole("img", { name: `${name} (sin imagen)` })).toHaveAttribute("src", /product-placeholder\.svg/);
  await expect(row.getByRole("cell", { name: "$25.50" })).toBeVisible();
  expect(await variantsOf(sku)).toMatchObject([{ sku, price_cents: 2550 }]);

  // The form of the product just created is not kept for the next one.
  await page.getByRole("link", { name: "Nuevo producto" }).click();
  await expect(page.getByRole("textbox", { name: "Nombre", ...exact })).toHaveValue("");
});

test("an admin generates variants from options, edits them and reopens the product", async ({ page }) => {
  await loginAs(page, "admin");
  await openNewProduct(page);
  const sku = unique("ZAP").toUpperCase();
  const name = `Zapato ${sku}`;
  await fillProduct(page, name, sku);
  await fillSingleVariant(page);

  await page.getByRole("button", { name: "Agregar opción" }).click();
  await page.getByRole("textbox", { name: "Nombre de la opción" }).fill("Talla");
  const values = page.getByRole("textbox", { name: "Valores" });
  await values.fill("31");
  await values.press("Enter");
  await values.pressSequentially("32,33,");
  const variants = page.getByRole("group", { name: /^Variante \d/ });
  await expect(variants).toHaveCount(3);
  await expect(variants.nth(1).getByLabel("SKU")).toHaveValue(`${sku}-32`);
  await expect(variants.nth(1).getByLabel("Precio (IVA incluido)")).toHaveValue("25,50");

  await variants.nth(1).getByLabel("Precio (IVA incluido)").fill("30");
  await page.getByRole("button", { name: "Quitar variante 33" }).click();
  await expect(variants).toHaveCount(2);
  await save(page, name);

  const row = await findInList(page, sku);
  await expect(row.getByRole("cell", { name: "$25.50 – $30.00" })).toBeVisible();
  await row.getByRole("link", { name: "Editar" }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(variants).toHaveCount(2);
  await expect(page.getByRole("group", { name: "Variante 31" }).getByLabel("Precio (IVA incluido)")).toHaveValue("25.50");
  await expect(page.getByRole("group", { name: "Variante 32" }).getByLabel("Precio (IVA incluido)")).toHaveValue("30.00");
  await expect(page.getByRole("button", { name: "Agregar variante 33" })).toBeVisible();
  expect(await variantsOf(sku)).toMatchObject([
    { name: "31", price_cents: 2550 },
    { name: "32", price_cents: 3000 },
  ]);

  // A new value does not bring back the removed combination, and dropping saved ones is announced.
  await values.fill("34");
  await values.press("Enter");
  await expect(variants).toHaveCount(3);
  await page.getByRole("button", { name: "Quitar 31" }).click();
  await expect(page.getByText("Al guardar se quitará 1 variante guardada.", { exact: false })).toBeVisible();
  await save(page, name);
  await expect(page.getByText("Al guardar se quitará")).toBeHidden();
  await expect(variants).toHaveCount(2);
  expect((await variantsOf(sku)).map((variant) => variant.name)).toEqual(["32", "34"]);
});

test("an admin uploads a product image and replaces it", async ({ page }) => {
  await loginAs(page, "admin");
  await openNewProduct(page);
  const sku = unique("IMG");
  const name = `Camiseta ${sku}`;
  await fillProduct(page, name, sku);
  await fillSingleVariant(page);
  await page.getByLabel("Imágenes del producto").setInputFiles("e2e/fixtures/product.png");
  await expect(page.getByRole("img", { name: `${name}, imagen 1` })).toBeVisible();
  await save(page, name);

  const row = await findInList(page, sku);
  const image = row.getByRole("img", { name });
  await expect(image).toHaveAttribute("src", /product-images/);
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);

  const stored = async () => {
    const { data } = await db.from("product_images").select("path, products!inner(sku)").eq("products.sku", sku);
    return data!.map((item) => item.path);
  };
  const [path] = await stored();

  await row.getByRole("link", { name: "Editar" }).click();
  await page.getByRole("button", { name: "Quitar imagen 1" }).click();
  await page.getByRole("button", { name: "Guardar producto" }).click();
  await expect(page.getByText("Producto guardado").last()).toBeVisible();
  await expect.poll(stored).toEqual([]);
  // The replaced file is gone from storage too.
  await expect.poll(async () => (await db.storage.from("product-images").exists(path)).data).toBe(false);
});

test("a duplicate SKU is explained and the typed values are kept", async ({ page }) => {
  const sku = unique("DUP");
  await loginAs(page, "admin");
  await openNewProduct(page);
  await fillProduct(page, `Original ${sku}`, sku);
  await fillSingleVariant(page);
  await save(page, `Original ${sku}`);

  await openNewProduct(page);
  await fillProduct(page, "Copia", sku.toLowerCase());
  await fillSingleVariant(page);
  await page.getByRole("button", { name: "Guardar producto" }).click();

  const productSku = page.getByRole("textbox", { name: "SKU", ...exact }).first();
  await expect(page.getByRole("alert").filter({ hasText: "Ya existe un producto con el SKU" })).toBeVisible();
  await expect(productSku).toHaveAttribute("aria-invalid", "true");
  await expect(productSku).toHaveValue(sku.toLowerCase());
  await expect(page.getByRole("textbox", { name: "Nombre", ...exact })).toHaveValue("Copia");
  const variant = page.getByRole("group", { name: "Variante única" });
  await expect(variant.getByLabel("Precio (IVA incluido)")).toHaveValue("25,50");
});

test("an unknown product is not found", async ({ page }) => {
  await loginAs(page, "admin");
  await page.goto("/products/00000000-0000-4000-8000-000000000000");
  await expect(page.getByText("This page could not be found.")).toBeVisible();
});

test("a seller cannot open the products", async ({ page }) => {
  await loginAs(page, "seller");
  await expect(page.getByRole("link", { name: "Productos" })).toHaveCount(0);
  await page.goto("/products");
  await expect(page).toHaveURL(/\/pos$/);
});

test("a save over someone else's newer version is rejected", async ({ page }) => {
  await loginAs(page, "admin");
  const sku = unique("VER");
  const { data } = await db.from("products").insert({ name: `Versión ${sku}`, sku }).select("id").single();
  await db.from("product_variants").insert({ product_id: data!.id, sku, name: "Única", price_cents: 100, position: 1 });

  await page.goto(`/products/${data!.id}`);
  await page.getByLabel("Costo").fill("1");
  await db.from("products").update({ name: "Cambiado por otra persona" }).eq("id", data!.id);
  await page.getByRole("button", { name: "Guardar producto" }).click();
  await expect(page.getByText("Alguien más guardó este producto.").first()).toBeVisible();
  await expect(page.getByLabel("Costo")).toHaveValue("1");
});

test("changing the filter keeps the page size", async ({ page }) => {
  await loginAs(page, "admin");
  await page.goto("/products?size=10&page=1");
  await page.getByRole("link", { name: "Archivados" }).click();
  await expect(page).toHaveURL(/status=archived/);
  await expect(page).toHaveURL(/size=10/);
});

test("initial stock is loaded while creating, with its movement, and locked afterwards", async ({ page }) => {
  const admin = await loginAs(page, "admin");
  await openNewProduct(page);
  const sku = unique("INI").toUpperCase();
  const name = `Inicial ${sku}`;
  await fillProduct(page, name, sku);
  await fillSingleVariant(page);
  await page.getByRole("button", { name: "Agregar opción" }).click();
  await page.getByRole("textbox", { name: "Nombre de la opción" }).fill("Talla");
  const values = page.getByRole("textbox", { name: "Valores" });
  for (const value of ["31", "32"]) {
    await values.fill(value);
    await values.press("Enter");
  }
  const variant = (value: string) => page.getByRole("group", { name: `Variante ${value}`, ...exact });
  await variant("31").getByLabel("Existencias iniciales").fill("1,5");
  await page.getByRole("button", { name: "Guardar producto" }).click();
  await expect(variant("31").getByText("Ingresa una cantidad entera.")).toBeVisible();
  await variant("31").getByLabel("Existencias iniciales").fill("6");
  await save(page, name);

  // Saved: shown, but only the inventory changes it.
  await expect(variant("31").getByRole("textbox", { name: "Existencias", ...exact })).toBeDisabled();
  await expect(variant("31").getByRole("textbox", { name: "Existencias", ...exact })).toHaveValue("6");
  await expect(variant("32").getByRole("textbox", { name: "Existencias", ...exact })).toHaveValue("0");
  await expect(page.getByRole("link", { name: "ajústalas en Inventario" })).toBeVisible();

  // A size added later is new, so it can start with stock.
  await values.fill("33");
  await values.press("Enter");
  await variant("33").getByLabel("Existencias iniciales").fill("2");
  await page.getByRole("button", { name: "Guardar producto" }).click();
  await expect(variant("33").getByRole("textbox", { name: "Existencias", ...exact })).toBeDisabled();
  await expect(variant("33").getByRole("textbox", { name: "Existencias", ...exact })).toHaveValue("2");

  const { data } = await db
    .from("movement_history")
    .select("sku, type, quantity, reason, author_name")
    .ilike("sku", `${sku}-%`)
    .order("sku");
  const movement = { type: "adjustment", reason: "Inicial", author_name: admin.email.split("@")[0] };
  expect(data).toEqual([
    { sku: `${sku}-31`, quantity: 6, ...movement },
    { sku: `${sku}-33`, quantity: 2, ...movement },
  ]);
});

test("a product without options also takes initial stock", async ({ page }) => {
  await loginAs(page, "admin");
  await openNewProduct(page);
  const sku = unique("INU");
  await fillProduct(page, `Balón ${sku}`, sku);
  await fillSingleVariant(page);
  await page.getByLabel("Existencias iniciales").fill("12");
  await save(page, `Balón ${sku}`);
  await expect(page.getByRole("textbox", { name: "Existencias", ...exact })).toHaveValue("12");
  await expect(page.getByRole("textbox", { name: "Existencias", ...exact })).toBeDisabled();
});
