import { expect, test } from "@playwright/test";
import { loginAs } from "./support";

test("the menu works on a phone without hydration errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  page.on("pageerror", (error) => errors.push(error.message));

  await page.setViewportSize({ width: 390, height: 844 });
  await loginAs(page, "seller");
  await page.goto("/customers");
  await page.getByRole("button", { name: "Abrir menú" }).click();
  await expect(page.getByRole("link", { name: "Clientes" })).toBeVisible();
  expect(errors.filter((text) => /hydrat/i.test(text))).toEqual([]);
});
