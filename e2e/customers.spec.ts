import { expect, test } from "@playwright/test";
import { db, loginAs, unique } from "./support";

test("a seller creates, finds and edits a customer, and cannot duplicate one", async ({ page }) => {
  await loginAs(page, "seller");
  await page.getByRole("link", { name: "Clientes" }).click();
  await expect(page.getByRole("heading", { name: "Clientes" })).toBeVisible();

  const identification = unique("id");
  const name = `José Peñalosa ${identification}`;
  await page.getByRole("button", { name: "Nuevo cliente" }).click();
  await page.getByLabel("Nombre").fill(name);
  await page.getByLabel("Identificación").fill(identification);
  await page.getByLabel("Dirección").fill("Calle Larga 1");
  await page.getByRole("button", { name: "Crear cliente" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  await page.getByLabel("Buscar clientes").fill(`jose penalosa ${identification}`);
  await expect(page).toHaveURL(/\?q=jose/);
  const row = page.getByRole("row", { name: identification });
  await expect(row.getByRole("cell", { name })).toBeVisible();
  await expect(page.getByRole("row")).toHaveCount(2);

  await row.getByRole("button", { name: "Editar" }).click();
  await page.getByLabel("Dirección").fill("Avenida Nueva 2");
  await page.getByLabel("Teléfono").fill("0991234567");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(row.getByRole("cell", { name: "Avenida Nueva 2" })).toBeVisible();
  await expect(row.getByRole("cell", { name: "0991234567" })).toBeVisible();

  await page.getByRole("button", { name: "Nuevo cliente" }).click();
  await page.getByLabel("Nombre").fill("Otra Persona");
  await page.getByLabel("Identificación").fill(identification.toUpperCase());
  await page.getByLabel("Dirección").fill("Calle 3");
  await page.getByRole("button", { name: "Crear cliente" }).click();
  await expect(page.getByText("Ya existe un cliente con esa identificación.")).toBeVisible();
  await expect(page.getByLabel("Identificación")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Nombre")).toHaveValue("Otra Persona");
  await expect(page.getByLabel("Identificación")).toHaveValue(identification.toUpperCase());
  await expect(page.getByLabel("Dirección")).toHaveValue("Calle 3");
});

test("the list is paginated and says when nothing matches", async ({ page }) => {
  const prefix = unique("pag");
  const { error } = await db.from("customers").insert(
    Array.from({ length: 26 }, (_, index) => ({
      full_name: `${prefix} ${String(index + 1).padStart(2, "0")}`,
      identification: `${prefix}-${index}`,
      address: "Calle 1",
    })),
  );
  expect(error).toBeNull();
  await loginAs(page, "seller");

  await page.goto(`/customers?q=${prefix}`);
  await expect(page.getByText("Página 1 de 2")).toBeVisible();
  await page.getByRole("link", { name: "Siguiente" }).click();
  await expect(page.getByText("Página 2 de 2")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`q=${prefix}&page=2`));
  await expect(page.getByRole("cell", { name: `${prefix} 26` })).toBeVisible();

  await page.getByLabel("Buscar clientes").fill(`${prefix} zzz`);
  await expect(page.getByText("No hay clientes que coincidan con la búsqueda.")).toBeVisible();
  await expect(page).not.toHaveURL(/page=/);
});

test("the page size can be chosen and is kept while browsing", async ({ page }) => {
  const prefix = unique("siz");
  const { error } = await db.from("customers").insert(
    Array.from({ length: 12 }, (_, index) => ({
      full_name: `${prefix} ${String(index + 1).padStart(2, "0")}`,
      identification: `${prefix}-${index}`,
      address: "Calle 1",
    })),
  );
  expect(error).toBeNull();
  await loginAs(page, "seller");
  await page.goto(`/customers?q=${prefix}`);
  const size = page.getByRole("combobox", { name: "Elementos por página" });
  await expect(size).toHaveText("25");
  // One row is the header.
  await expect(page.getByRole("row")).toHaveCount(13);

  await size.click();
  await expect(page.getByRole("option")).toHaveText(["5", "10", "25", "50"]);
  await page.getByRole("option", { name: "5", exact: true }).click();
  await expect(page.getByRole("row")).toHaveCount(6);
  await page.getByRole("link", { name: "Siguiente" }).click();
  await expect(page.getByText("Página 2 de 3")).toBeVisible();
  await expect(page.getByRole("cell", { name: `${prefix} 06` })).toBeVisible();

  // Another size starts again from the first page.
  await size.click();
  await page.getByRole("option", { name: "10", exact: true }).click();
  await expect(page.getByText("Página 1 de 2")).toBeVisible();
  await expect(page.getByRole("row")).toHaveCount(11);
});

test("customers can be sorted by name or creation date, both ways", async ({ page }) => {
  const prefix = unique("ord");
  for (const [name, date] of [
    ["Bruno", "2026-01-01"],
    ["Ana", "2026-01-02"],
    ["Carla", "2026-01-03"],
  ]) {
    const { error } = await db.from("customers").insert({
      full_name: `${name} ${prefix}`,
      identification: `${prefix}-${name}`,
      address: "Calle 1",
      created_at: `${date}T15:00:00Z`,
    });
    expect(error).toBeNull();
  }
  await loginAs(page, "seller");
  await page.goto(`/customers?q=${prefix}`);
  const names = page.locator("tbody tr td:first-child");
  const inOrder = (...list: string[]) => expect(names).toHaveText(list.map((name) => `${name} ${prefix}`));
  const choose = async (label: string, option: string) => {
    await page.getByRole("combobox", { name: label }).click();
    await page.getByRole("option", { name: option }).click();
  };

  await inOrder("Ana", "Bruno", "Carla");
  await choose("Sentido del orden", "Descendente");
  await inOrder("Carla", "Bruno", "Ana");
  await choose("Ordenar por", "Fecha de alta");
  await inOrder("Carla", "Ana", "Bruno");
  await choose("Sentido del orden", "Ascendente");
  await inOrder("Bruno", "Ana", "Carla");
  await expect(page).toHaveURL(new RegExp(`q=${prefix}`));
});
