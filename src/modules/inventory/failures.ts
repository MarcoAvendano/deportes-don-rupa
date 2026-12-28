import type { ActionResult } from "@/shared/lib/action-result";

function atField(field: string, error: string): ActionResult<never> {
  return { ok: false, error, fieldErrors: { [field]: error } };
}

/** Turns an `adjust_stock` error into a message next to its field. Null when unknown. */
export function adjustFailure(code: string, detail: string | null): ActionResult<never> | null {
  switch (code) {
    case "insufficient_stock":
      return atField("quantity", `No hay suficientes existencias: unidades disponibles, ${detail}.`);
    case "no_change":
      return atField("quantity", "El conteo coincide con las existencias actuales.");
    case "invalid_adjustment":
      if (detail === "quantity") return atField("quantity", "Revisa la cantidad.");
      if (detail === "reason") return atField("reason", "Revisa el motivo.");
      return { ok: false, error: "Revisa los datos ingresados." };
    case "variant_not_found":
      return { ok: false, error: "La variante ya no existe." };
    default:
      return null;
  }
}
