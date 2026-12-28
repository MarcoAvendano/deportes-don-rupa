import { describe, expect, it } from "vitest";
import { adjustStockSchema, previewAdjustment } from "./schemas";
import { formatQuantity } from "./types";

const variant_id = "00000000-0000-4000-8000-000000000001";
const request_id = "00000000-0000-4000-8000-000000000002";
const parse = (changes: Record<string, string>) =>
  adjustStockSchema.safeParse({ variant_id, request_id, mode: "increase", quantity: "5", reason: "Compra", ...changes });
const issue = (changes: Record<string, string>) => {
  const result = parse(changes);
  return result.success ? null : [result.error.issues[0].path.join("."), result.error.issues[0].message];
};

describe("adjustStockSchema", () => {
  it("reads the form and trims the reason", () => {
    expect(parse({ quantity: " 12 ", reason: "  Compra  " }).data).toEqual({
      variant_id,
      request_id,
      mode: "increase",
      quantity: 12,
      reason: "Compra",
    });
  });

  it("accepts whole numbers only", () => {
    for (const quantity of ["", "1.5", "1,5", "-1", "1e3", "abc"]) {
      expect(issue({ quantity })).toEqual(["quantity", "Ingresa un número entero."]);
    }
  });

  it("limits the quantity by mode", () => {
    expect(issue({ quantity: "0" })).toEqual(["quantity", "La cantidad debe ser mayor que cero."]);
    expect(issue({ mode: "decrease", quantity: "0" })).toEqual(["quantity", "La cantidad debe ser mayor que cero."]);
    expect(parse({ mode: "count", quantity: "0" }).success).toBe(true);
    expect(parse({ quantity: "1000000" }).success).toBe(true);
    expect(issue({ quantity: "1000001" })).toEqual(["quantity", "El máximo es 1000000."]);
  });

  it("requires a reason of at most 200 characters", () => {
    expect(issue({ reason: "  " })).toEqual(["reason", "Ingresa el motivo."]);
    expect(parse({ reason: "a".repeat(200) }).success).toBe(true);
    expect(issue({ reason: "a".repeat(201) })).toEqual(["reason", "El motivo es demasiado largo."]);
  });

  it("requires the id that makes retries safe", () => {
    expect(parse({ request_id: "" }).success).toBe(false);
  });

  it("rejects an unknown mode", () => {
    expect(parse({ mode: "other" }).success).toBe(false);
  });
});

describe("previewAdjustment", () => {
  const level = { onHand: 10, reserved: 3 };

  it("shows the resulting stock of each mode", () => {
    expect(previewAdjustment("increase", "5", level)).toEqual({ onHand: 15, problem: null });
    expect(previewAdjustment("decrease", "7", level)).toEqual({ onHand: 3, problem: null });
    expect(previewAdjustment("count", "4", level)).toEqual({ onHand: 4, problem: null });
  });

  it("warns about what the database would reject", () => {
    expect(previewAdjustment("decrease", "8", level)).toEqual({ onHand: 2, problem: "insufficient_stock" });
    expect(previewAdjustment("count", "10", level)).toEqual({ onHand: 10, problem: "no_change" });
  });

  it("has nothing to show for an invalid quantity", () => {
    for (const quantity of ["", "0", "1.5", "1000001"]) {
      expect(previewAdjustment("increase", quantity, level)).toBeNull();
    }
  });
});

describe("formatQuantity", () => {
  it("always writes the sign", () => {
    expect(formatQuantity(5)).toBe("+5");
    expect(formatQuantity(-5)).toBe("−5");
  });
});
