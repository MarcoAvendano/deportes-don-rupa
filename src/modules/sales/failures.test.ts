import { describe, expect, it } from "vitest";
import { saleFailure } from "./failures";
import { isSameSale, type StoredSale } from "./schemas";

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

const stored: StoredSale = {
  customer_id: "c1",
  discount_type: "percent",
  discount_value: 1000,
  payment_method: "cash",
  received_cents: 5000,
  transfer_reference: null,
  sale_items: [
    { variant_id: "v1", quantity: 2, discount_type: "amount", discount_value: 100 },
    { variant_id: "v2", quantity: 1, discount_type: null, discount_value: null },
  ],
};
const sale = {
  id: "s1",
  customer_id: "c1",
  discount: { type: "percent" as const, value: 1000 },
  items: [
    { variant_id: "v2", quantity: 1, discount: null },
    { variant_id: "v1", quantity: 2, discount: { type: "amount" as const, value: 100 } },
  ],
};
const payment = { method: "cash" as const, received_cents: 5000, reference: null };

describe("isSameSale", () => {
  it("accepts an unchanged retry, in any order, with or without payment", () => {
    expect(isSameSale(stored, sale, payment)).toBe(true);
    expect(isSameSale(stored, sale)).toBe(true);
  });

  it.each([
    ["another customer", { ...sale, customer_id: null }, payment],
    ["another order discount", { ...sale, discount: null }, payment],
    ["one item less", { ...sale, items: sale.items.slice(1) }, payment],
    ["one item more", { ...sale, items: [...sale.items, { variant_id: "v3", quantity: 1, discount: null }] }, payment],
    ["another quantity", { ...sale, items: [{ ...sale.items[0], quantity: 2 }, sale.items[1]] }, payment],
    ["another line discount", { ...sale, items: [sale.items[0], { ...sale.items[1], discount: null }] }, payment],
    ["another amount received", sale, { ...payment, received_cents: 6000 }],
    ["another method", sale, { method: "transfer" as const, received_cents: null, reference: null }],
  ])("rejects %s", (_, changedSale, changedPayment) => {
    expect(isSameSale(stored, changedSale, changedPayment)).toBe(false);
  });
});
