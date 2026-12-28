import { formatCents } from "@/shared/lib/money";

const MESSAGES: Record<string, string> = {
  sale_not_found: "No se encontró la venta.",
  sale_not_draft: "La venta ya no es un borrador.",
  empty_sale: "Agrega al menos un producto.",
  invalid_payload: "Revisa los datos de la venta.",
  duplicate_item: "Hay un producto repetido en el carrito.",
  customer_not_found: "El cliente ya no existe. Elige otro.",
  insufficient_payment: "El monto recibido no cubre el total.",
};

/** The Spanish message for an error of the sale functions. Null when the code is unknown. */
export function saleFailure(code: string, detail: string | null): string | null {
  switch (code) {
    case "insufficient_stock": {
      const { name, sku, available } = JSON.parse(detail!) as { name: string; sku: string; available: number };
      return `No hay suficientes unidades de ${name} (${sku}): disponibles, ${available}.`;
    }
    case "variant_unavailable":
      return `${detail || "Un producto del carrito"} ya no está disponible para la venta.`;
    case "total_changed":
      return `El total cambió: ahora es ${formatCents(Number(detail))}. Revisa el carrito y vuelve a cobrar.`;
    case "invalid_discount":
      return detail === "order" ? "El descuento de la venta no es válido." : `El descuento de ${detail} no es válido.`;
    default:
      return MESSAGES[code] ?? null;
  }
}
