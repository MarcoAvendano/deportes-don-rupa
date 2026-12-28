import { describe, expect, it } from "vitest";
import { saveFailure } from "./failures";

const payload = { variants: [{ sku: "A-1", name: "31" }, { sku: "a-2", name: "32" }] };

describe("saveFailure", () => {
  it("points at the product SKU", () => {
    expect(saveFailure("duplicate_product_sku", "A", payload)).toEqual({
      ok: false,
      error: "Ya existe un producto con el SKU A.",
      fieldErrors: { sku: "Ya existe un producto con el SKU A." },
    });
  });

  it("points at the stock of a variant that already existed", () => {
    expect(saveFailure("initial_stock_not_allowed", "32", payload)).toMatchObject({
      fieldErrors: { "variants.1.initial_stock": "La variante 32 ya existía. Ajusta sus existencias desde Inventario." },
    });
  });

  it("points at the variant it names", () => {
    expect(saveFailure("duplicate_variant_sku", "A-2", payload)).toMatchObject({
      fieldErrors: { "variants.1.sku": "Ya existe una variante con el SKU A-2." },
    });
    expect(saveFailure("duplicate_variant_combination", "31", payload)).toMatchObject({
      fieldErrors: { "variants.0.name": "La combinación de opciones está repetida: 31." },
    });
    expect(saveFailure("invalid_variant", "32", payload)).toMatchObject({
      fieldErrors: { "variants.1.name": "Revisa la variante 32." },
    });
  });

  it("names a removed variant that still has stock", () => {
    // It is no longer in the payload, so there is no field to point at.
    expect(saveFailure("variant_has_stock", "33", payload)).toEqual({
      ok: false,
      error: "La variante 33 tiene existencias o unidades reservadas. Ajusta el stock a cero antes de quitarla.",
    });
  });

  it("is general when no field can be named", () => {
    expect(saveFailure("invalid_variant", "Otra", payload)).toEqual({ ok: false, error: "Revisa la variante Otra." });
    expect(saveFailure("product_not_found", "x", payload)).toEqual({ ok: false, error: "El producto ya no existe." });
    expect(saveFailure("invalid_payload", "options", payload)).toEqual({
      ok: false,
      error: "Revisa los datos ingresados.",
    });
    expect(saveFailure("XX000", null, payload)).toBeNull();
  });
});
