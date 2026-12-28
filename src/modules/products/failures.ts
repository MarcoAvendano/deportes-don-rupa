import type { ActionResult } from "@/shared/lib/action-result";

type NamedVariants = { variants: { sku: string; name: string }[] };

/** Turns a `save_product` error into a message next to the field it names. Null when unknown. */
export function saveFailure(code: string, detail: string | null, payload: NamedVariants): ActionResult<never> | null {
  const label = detail ?? "";

  function atVariants(field: "sku" | "name", error: string, errorField: string = field): ActionResult<never> {
    const fieldErrors: Record<string, string> = {};
    payload.variants.forEach((variant, index) => {
      if (variant[field].toLowerCase() === label.toLowerCase()) fieldErrors[`variants.${index}.${errorField}`] = error;
    });
    return Object.keys(fieldErrors).length ? { ok: false, error, fieldErrors } : { ok: false, error };
  }

  switch (code) {
    case "duplicate_product_sku": {
      const error = `Ya existe un producto con el SKU ${label}.`;
      return { ok: false, error, fieldErrors: { sku: error } };
    }
    case "duplicate_variant_sku":
      return atVariants("sku", `Ya existe una variante con el SKU ${label}.`);
    case "duplicate_variant_combination":
      return atVariants("name", `La combinación de opciones está repetida: ${label}.`);
    case "initial_stock_not_allowed":
      return atVariants(
        "name",
        `La variante ${label} ya existía. Ajusta sus existencias desde Inventario.`,
        "initial_stock",
      );
    case "invalid_variant":
      return atVariants("name", `Revisa la variante ${label}.`);
    // The removed variant is no longer in the payload, so there is no field to point at.
    case "variant_has_stock":
      return {
        ok: false,
        error: `La variante ${label} tiene existencias o unidades reservadas. Ajusta el stock a cero antes de quitarla.`,
      };
    case "product_not_found":
      return { ok: false, error: "El producto ya no existe." };
    case "product_changed":
      return { ok: false, error: "Alguien más guardó este producto. Recarga la página para ver sus cambios." };
    case "invalid_payload":
      return { ok: false, error: "Revisa los datos ingresados." };
    default:
      return null;
  }
}
