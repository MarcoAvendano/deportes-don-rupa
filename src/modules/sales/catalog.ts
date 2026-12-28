import "server-only";
import type { createClient } from "@/shared/supabase/server";
import type { CartVariant } from "./types";

type Client = Awaited<ReturnType<typeof createClient>>;

export const CATALOG_COLUMNS =
  "variant_id, product_name, variant_name, sku, image_path, price_cents, available, product_status, variant_status";

// View columns are typed as nullable; only the image can really be null.
type CatalogRow = {
  variant_id: string | null;
  product_name: string | null;
  variant_name: string | null;
  sku: string | null;
  image_path: string | null;
  price_cents: number | null;
  available: number | null;
  product_status: string | null;
  variant_status: string | null;
};

type HeldLine = {
  variant_id: string;
  product_name: string;
  variant_name: string;
  sku: string;
  unit_price_cents: number;
  quantity: number;
};

/** The lines a draft already holds, by variant. Empty when the sale is not a readable draft. */
export async function heldLines(supabase: Client, saleId: string | null): Promise<Map<string, HeldLine>> {
  if (!saleId) return new Map();
  const { data, error } = await supabase
    .from("sale_items")
    .select("variant_id, product_name, variant_name, sku, unit_price_cents, quantity, sales!inner(status)")
    .eq("sale_id", saleId)
    .eq("sales.status", "draft");
  if (error) throw new Error("Could not read the draft lines", { cause: error });
  return new Map(data.map((line) => [line.variant_id, line]));
}

/** A line in the draft keeps its price and names, and its reservation is available to it. */
export function toCartVariant(row: CatalogRow, held: Map<string, HeldLine>): CartVariant {
  const line = held.get(row.variant_id!);
  return {
    variantId: row.variant_id!,
    productName: line?.product_name ?? row.product_name!,
    variantName: line?.variant_name ?? row.variant_name!,
    sku: line?.sku ?? row.sku!,
    imagePath: row.image_path,
    priceCents: line?.unit_price_cents ?? row.price_cents!,
    available: row.available! + (line?.quantity ?? 0),
    sellable: Boolean(line) || (row.product_status === "active" && row.variant_status === "active"),
  };
}

export async function cartVariants(supabase: Client, variantIds: string[], saleId: string | null) {
  const [held, { data, error }] = await Promise.all([
    heldLines(supabase, saleId),
    supabase.from("variant_catalog").select(CATALOG_COLUMNS).in("variant_id", variantIds),
  ]);
  if (error) throw new Error("Could not read the catalog", { cause: error });
  return data.map((row) => toCartVariant(row, held));
}
