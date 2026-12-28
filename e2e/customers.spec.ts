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
    Array.from({ length: 21 }, (_, index) => ({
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
  await expect(page.getByRole("cell", { name: `${prefix} 21` })).toBeVisible();

  await page.getByLabel("Buscar clientes").fill(`${prefix} zzz`);
  await expect(page.getByText("No hay clientes que coincidan con la búsqueda.")).toBeVisible();
  await expect(page).not.toHaveURL(/page=/);
});
