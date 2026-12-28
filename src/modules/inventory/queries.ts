import "server-only";
import { z } from "zod";
import { requireAdmin } from "@/modules/auth/server";
import { containsPattern, pageRange } from "@/shared/lib/search";
import { createClient } from "@/shared/supabase/server";
import type { MovementPage, MovementType, StockFilter, StockItem, StockPage } from "./types";

const STOCK_COLUMNS = "variant_id, product_name, variant_name, sku, image_path, on_hand, reserved, available";

// View columns are typed as nullable; only the image and the reason can really be null.
type StockRow = {
  variant_id: string | null;
  product_name: string | null;
  variant_name: string | null;
  sku: string | null;
  image_path: string | null;
  on_hand: number | null;
  reserved: number | null;
  available: number | null;
};

function toStockItem(row: StockRow): StockItem {
  return {
    variantId: row.variant_id!,
    productName: row.product_name!,
    variantName: row.variant_name!,
    sku: row.sku!,
    imagePath: row.image_path,
    onHand: row.on_hand!,
    reserved: row.reserved!,
    available: row.available!,
  };
}

/** A page past the end is an error or an empty result, depending on the offset. */
function pastTheEnd(page: number, error: { code: string } | null, rows: unknown[] | null) {
  return page > 1 && (error?.code === "PGRST103" || rows?.length === 0);
}

export async function listStock({
  q,
  page,
  pageSize,
  stock,
}: {
  q: string;
  page: number;
  pageSize: number;
  stock: StockFilter;
}): Promise<StockPage> {
  await requireAdmin();
  const supabase = await createClient();
  const { from, to } = pageRange(page, pageSize);
  let query = supabase
    .from("variant_catalog")
    .select(STOCK_COLUMNS, { count: "exact" })
    // Archived variants, or products, stay only while there are units left.
    .or("on_hand.gt.0,and(variant_status.neq.archived,product_status.neq.archived)");
  if (q) query = query.ilike("search_text", containsPattern(q));
  if (stock === "out") query = query.eq("available", 0);
  const { data, count, error } = await query
    .order("product_name")
    .order("product_id")
    .order("variant_name")
    .order("variant_id")
    .range(from, to);

  if (pastTheEnd(page, error, data)) return listStock({ q, stock, page: 1, pageSize });
  if (error) throw new Error("Could not list stock", { cause: error });
  return { items: data.map(toStockItem), total: count ?? data.length, page };
}

/** One variant, archived or not. Null when the id does not name one. */
export async function getStockItem(variantId: string): Promise<StockItem | null> {
  await requireAdmin();
  if (!z.uuid().safeParse(variantId).success) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("variant_catalog")
    .select(STOCK_COLUMNS)
    .eq("variant_id", variantId)
    .maybeSingle();
  if (error) throw new Error("Could not read the variant", { cause: error });
  return data && toStockItem(data);
}

export async function listMovements({
  q,
  page,
  pageSize,
  type,
  variantId,
}: {
  q: string;
  page: number;
  pageSize: number;
  type: MovementType | null;
  variantId: string | null;
}): Promise<MovementPage> {
  await requireAdmin();
  // An id that cannot exist matches nothing, instead of failing the query.
  if (variantId && !z.uuid().safeParse(variantId).success) return { movements: [], total: 0, page: 1 };
  const supabase = await createClient();
  const { from, to } = pageRange(page, pageSize);
  let query = supabase
    .from("movement_history")
    .select(
      "id, variant_id, product_name, variant_name, sku, type, quantity, on_hand_after, reason, author_name, created_at, sale_id, sale_number",
      { count: "exact" },
    );
  if (q) query = query.ilike("search_text", containsPattern(q));
  if (type) query = query.eq("type", type);
  if (variantId) query = query.eq("variant_id", variantId);
  const { data, count, error } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, to);

  if (pastTheEnd(page, error, data)) return listMovements({ q, type, variantId, page: 1, pageSize });
  if (error) throw new Error("Could not list movements", { cause: error });
  const movements = data.map((row) => ({
    id: row.id!,
    variantId: row.variant_id!,
    productName: row.product_name!,
    variantName: row.variant_name!,
    sku: row.sku!,
    type: row.type!,
    quantity: row.quantity!,
    onHandAfter: row.on_hand_after!,
    reason: row.reason,
    authorName: row.author_name!,
    createdAt: row.created_at!,
    sale: row.sale_id ? { id: row.sale_id, number: row.sale_number! } : null,
  }));
  return { movements, total: count ?? movements.length, page };
}
