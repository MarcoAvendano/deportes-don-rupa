import type { Enums } from "@/shared/supabase/database.types";
import type { Discount } from "./totals";

export type SaleStatus = Enums<"sale_status">;
export type PaymentMethod = Enums<"payment_method">;

export const SALE_STATUS_LABELS: Record<SaleStatus, string> = {
  draft: "Borrador",
  confirmed: "Confirmada",
  cancelled: "Cancelada",
  voided: "Anulada",
};

export const PAYMENT_LABELS: Record<PaymentMethod, string> = { cash: "Efectivo", transfer: "Transferencia" };

export const FINAL_CONSUMER = "Consumidor final";

export type StatusFilter = "all" | "confirmed" | "draft" | "cancelled" | "voided";

/** How many of the units sold came back. */
export type ReturnedState = "none" | "partial" | "full";

/** A variant as the point of sale sees it for one sale. */
export type CartVariant = {
  variantId: string;
  productName: string;
  variantName: string;
  sku: string;
  imagePath: string | null;
  /** The price this sale would charge: a saved draft keeps its own. */
  priceCents: number;
  /** Units this sale can hold, its own reservation included. */
  available: number;
  /** False when it cannot be added to this sale any more. */
  sellable: boolean;
};

export type SaleCustomer = { id: string; fullName: string; identification: string };

export type Draft = {
  id: string;
  /** Changes on every save. */
  version: string;
  customer: SaleCustomer | null;
  discount: Discount | null;
  lines: { variant: CartVariant; quantity: number; discount: Discount | null }[];
};

export type ConfirmedSale = {
  id: string;
  number: number;
  totalCents: number;
  /** Null for transfers. */
  changeCents: number | null;
};

export type SaleSummary = {
  id: string;
  number: number | null;
  status: SaleStatus;
  date: string;
  /** How long ago a draft was started. Null for other sales. */
  age: string | null;
  customerName: string | null;
  sellerName: string;
  totalCents: number;
  refundedCents: number;
  returned: ReturnedState;
};

export type SaleReturn = {
  id: string;
  kind: Enums<"return_kind">;
  date: string;
  authorName: string;
  reason: string;
  method: PaymentMethod;
  refundCents: number;
  items: { saleItemId: string; quantity: number }[];
};

export type SalePage = { sales: SaleSummary[]; total: number; page: number };

export type SaleDetail = Omit<SaleSummary, "age"> & {
  customerIdentification: string | null;
  subtotalCents: number;
  discount: Discount | null;
  discountCents: number;
  payment: {
    method: PaymentMethod;
    receivedCents: number | null;
    changeCents: number | null;
    reference: string | null;
  } | null;
  items: {
    id: string;
    productName: string;
    variantName: string;
    sku: string;
    unitPriceCents: number;
    quantity: number;
    discount: Discount | null;
    discountCents: number;
    totalCents: number;
    /** After its share of the order discount: what returns refund from. */
    netCents: number;
    returnedQuantity: number;
    refundedCents: number;
  }[];
  /** Oldest first. */
  returns: SaleReturn[];
};

export function formatAge(since: string, now: number): string {
  const minutes = Math.floor((now - new Date(since).getTime()) / 60_000);
  if (minutes < 1) return "Hace un momento";
  if (minutes < 60) return `Hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Hace ${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "Hace 1 día" : `Hace ${days} días`;
}
