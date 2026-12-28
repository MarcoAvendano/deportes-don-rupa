import { describe, expect, it } from "vitest";
import { saleFailure } from "./failures";

describe("saleFailure", () => {
  it("names the product that ran out, with what is left", () => {
    const detail = JSON.stringify({ name: "Zapato · 31", sku: "Z-31", available: 2 });
    expect(saleFailure("insufficient_stock", detail)).toBe(
      "No hay suficientes unidades de Zapato · 31 (Z-31): disponibles, 2.",
    );
  });

  it("names the unavailable product when it is known", () => {
    expect(saleFailure("variant_unavailable", "Zapato · 31")).toBe("Zapato · 31 ya no está disponible para la venta.");
    expect(saleFailure("variant_unavailable", "")).toBe("Un producto del carrito ya no está disponible para la venta.");
  });

  it("says the new total", () => {
    expect(saleFailure("total_changed", "1250")).toBe("El total cambió: ahora es $12.50. Revisa el carrito y vuelve a cobrar.");
  });

  it("says which discount is wrong", () => {
    expect(saleFailure("invalid_discount", "order")).toBe("El descuento de la venta no es válido.");
    expect(saleFailure("invalid_discount", "Zapato · 31")).toBe("El descuento de Zapato · 31 no es válido.");
  });

  it("knows every code of the database and nothing else", () => {
    for (const code of [
      "sale_not_found",
      "sale_not_draft",
      "empty_sale",
      "invalid_payload",
      "duplicate_item",
      "customer_not_found",
      "insufficient_payment",
    ]) {
      expect(saleFailure(code, null)).toBeTruthy();
    }
    expect(saleFailure("something else", null)).toBeNull();
  });
});

describe("saleFailure for returns", () => {
  it("says how many units of the product are left", () => {
    const detail = JSON.stringify({ name: "Zapato · 31", returnable: 1 });
    expect(saleFailure("excess_quantity", detail)).toBe(
      "No se pueden devolver tantas unidades de Zapato · 31: quedan 1 por devolver.",
    );
  });

  it("knows every code of the returns", () => {
    for (const code of ["sale_not_confirmed", "item_not_found", "nothing_to_return", "invalid_reason"]) {
      expect(saleFailure(code, null)).toBeTruthy();
    }
  });
});
