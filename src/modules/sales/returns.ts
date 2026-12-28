import { SALE_STATUS_LABELS, type ReturnedState, type SaleStatus } from "./types";

type ReturnableLine = { netCents: number; quantity: number; returnedQuantity: number; refundedCents: number };

/**
 * What returning `units` more of a line refunds: the preview of `private.apply_return`.
 * Null when that many units cannot be returned. BigInt because the product can be large.
 */
export function refundFor(line: ReturnableLine, units: number): number | null {
  if (!Number.isInteger(units) || units < 0 || units > line.quantity - line.returnedQuantity) return null;
  if (units === 0) return 0;
  const returned = BigInt(line.returnedQuantity + units);
  return Number((BigInt(line.netCents) * returned) / BigInt(line.quantity)) - line.refundedCents;
}

export function returnedState(hasReturns: boolean, fullyReturned: boolean): ReturnedState {
  return !hasReturns ? "none" : fullyReturned ? "full" : "partial";
}

export function saleStatusLabel(status: SaleStatus, returned: ReturnedState): string {
  if (status === "confirmed" && returned !== "none") return returned === "full" ? "Devuelta" : "Devolución parcial";
  return SALE_STATUS_LABELS[status];
}
