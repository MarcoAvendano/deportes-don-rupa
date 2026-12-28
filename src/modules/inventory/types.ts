import type { Enums } from "@/shared/supabase/database.types";

export type MovementType = Enums<"movement_type">;

export const MOVEMENT_LABELS: Record<MovementType, string> = {
  adjustment: "Ajuste",
  sale: "Venta",
  void: "Anulación",
  return: "Devolución",
};

export type AdjustMode = "increase" | "decrease" | "count";

/** `out` keeps the variants with nothing available. */
export type StockFilter = "all" | "out";

/** A signed quantity: the sign is text, so it does not depend on colour. */
export function formatQuantity(quantity: number): string {
  return quantity > 0 ? `+${quantity}` : `−${Math.abs(quantity)}`;
}

export type StockItem = {
  variantId: string;
  productName: string;
  variantName: string;
  sku: string;
  imagePath: string | null;
  onHand: number;
  reserved: number;
  available: number;
};

export type Movement = {
  id: number;
  variantId: string;
  productName: string;
  variantName: string;
  sku: string;
  type: MovementType;
  quantity: number;
  onHandAfter: number;
  reason: string | null;
  authorName: string;
  createdAt: string;
  /** The sale that moved the stock, if one did. */
  sale: { id: string; number: number } | null;
};

export type StockPage = {
  items: StockItem[];
  total: number;
  /** The page actually shown, which is 1 when the requested one does not exist. */
  page: number;
};

export type MovementPage = { movements: Movement[]; total: number; page: number };
