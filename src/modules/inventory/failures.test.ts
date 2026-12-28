import { describe, expect, it } from "vitest";
import { adjustFailure } from "./failures";

function atField(field: string, error: string) {
  return { ok: false, error, fieldErrors: { [field]: error } };
}

describe("adjustFailure", () => {
  it("puts stock problems on the quantity", () => {
    expect(adjustFailure("insufficient_stock", "3")).toEqual(
      atField("quantity", "No hay suficientes existencias: unidades disponibles, 3."),
    );
    expect(adjustFailure("no_change", null)).toEqual(
      atField("quantity", "El conteo coincide con las existencias actuales."),
    );
  });

  it("puts an invalid value on the input the database names", () => {
    expect(adjustFailure("invalid_adjustment", "reason")).toEqual(atField("reason", "Revisa el motivo."));
    expect(adjustFailure("invalid_adjustment", "quantity")).toEqual(atField("quantity", "Revisa la cantidad."));
    expect(adjustFailure("invalid_adjustment", "mode")).toEqual({ ok: false, error: "Revisa los datos ingresados." });
  });

  it("is general for a missing variant and null when unknown", () => {
    expect(adjustFailure("variant_not_found", null)).toEqual({ ok: false, error: "La variante ya no existe." });
    expect(adjustFailure("XX000", null)).toBeNull();
  });
});
