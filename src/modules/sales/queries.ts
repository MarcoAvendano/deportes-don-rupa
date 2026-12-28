import "server-only";
import { requireUser } from "@/modules/auth/server";
import { containsPattern, pageRange } from "@/shared/lib/search";
import { createClient } from "@/shared/supabase/server";
import { cartVariants } from "./catalog";
import { saleIdSchema } from "./schemas";
import { returnedState } from "./returns";
import type { Discount } from "./totals";
import { formatAge, type Draft, type SaleDetail, type SalePage, type SaleStatus, type StatusFilter } from "./types";

const toDiscount = (type: Discount["type"] | null, value: number | null): Discount | null =>
  type ? { type, value: value! } : null;

const LIST_COLUMNS = "id, number, status, seller_name, customer_name, total_cents, created_at, sale_date, refunded_cents, has_returns, fully_returned";

// View columns are typed as nullable; only the number and the customer can really be null.
type ListRow = {
  id: string | null;
  number: number | null;
  status: SaleStatus | null;
  seller_name: string | null;
  customer_name: string | null;
  total_cents: number | null;
  created_at: string | null;
  sale_date: string | null;
  refunded_cents: number | null;
  has_returns: boolean | null;
  fully_returned: boolean | null;
};

function toSummary(row: ListRow) {
  return {
    id: row.id!,
    number: row.number,
    status: row.status!,
    date: row.sale_date!,
    customerName: row.customer_name,
    sellerName: row.seller_name!,
    totalCents: row.total_cents!,
    refundedCents: row.refunded_cents!,
    returned: returnedState(row.has_returns!, row.fully_returned!),
  };
}

/** RLS gives a seller their own sales only. */
export async function listSales({
  q,
  page,
  pageSize,
  status,
}: {
  q: string;
  page: number;
  pageSize: number;
  status: StatusFilter;
}): Promise<SalePage> {
  await requireUser();
  const supabase = await createClient();
  const { from, to } = pageRange(page, pageSize);
  let query = supabase.from("sales_list").select(LIST_COLUMNS, { count: "exact" });
  // "#12" is how a number is written.
  const term = q.replace(/^#/, "");
  if (term) query = query.ilike("search_text", containsPattern(term));
  if (status !== "all") query = query.eq("status", status);
  const { data, count, error } = await query.order("sale_date", { ascending: false }).order("id").range(from, to);

  // A page past the end is an error or an empty result, depending on the offset.
  const pastTheEnd = page > 1 && (error?.code === "PGRST103" || data?.length === 0);
  if (pastTheEnd) return listSales({ q, status, page: 1, pageSize });
  if (error) throw new Error("Could not list sales", { cause: error });
  const now = Date.now();
  const sales = data.map((row) => ({
    ...toSummary(row),
    age: row.status === "draft" ? formatAge(row.created_at!, now) : null,
  }));
  return { sales, total: count ?? sales.length, page };
}

/** Null when the sale does not exist or belongs to someone else. */
export async function getSale(id: string): Promise<SaleDetail | null> {
  await requireUser();
  if (!saleIdSchema.safeParse(id).success) return null;
  const supabase = await createClient();
  const [summary, sale] = await Promise.all([
    supabase.from("sales_list").select(LIST_COLUMNS).eq("id", id).maybeSingle(),
    supabase
      .from("sales")
      .select(
        "customer_identification, subtotal_cents, discount_type, discount_value, discount_cents, payment_method, received_cents, change_cents, transfer_reference, customers(identification), sale_items(id, position, product_name, variant_name, sku, unit_price_cents, quantity, discount_type, discount_value, discount_cents, total_cents, net_cents, returned_quantity, refunded_cents), sale_returns(id, kind, reason, refund_method, refund_cents, created_by_name, created_at, sale_return_items(sale_item_id, quantity))",
      )
      .eq("id", id)
      .order("position", { referencedTable: "sale_items" })
      .order("created_at", { referencedTable: "sale_returns" })
      .maybeSingle(),
  ]);
  const error = summary.error ?? sale.error;
  if (error) throw new Error("Could not read the sale", { cause: error });
  const row = sale.data;
  if (!row || !summary.data) return null;

  return {
    ...toSummary(summary.data),
    customerIdentification: row.customer_identification ?? row.customers?.identification ?? null,
    subtotalCents: row.subtotal_cents,
    discount: toDiscount(row.discount_type, row.discount_value),
    discountCents: row.discount_cents,
    payment: row.payment_method && {
      method: row.payment_method,
      receivedCents: row.received_cents,
      changeCents: row.change_cents,
      reference: row.transfer_reference,
    },
    items: row.sale_items.map((item) => ({
      id: item.id,
      productName: item.product_name,
      variantName: item.variant_name,
      sku: item.sku,
      unitPriceCents: item.unit_price_cents,
      quantity: item.quantity,
      discount: toDiscount(item.discount_type, item.discount_value),
      discountCents: item.discount_cents,
      totalCents: item.total_cents,
      netCents: item.net_cents,
      returnedQuantity: item.returned_quantity,
      refundedCents: item.refunded_cents,
    })),
    returns: row.sale_returns.map((entry) => ({
      id: entry.id,
      kind: entry.kind,
      date: entry.created_at,
      authorName: entry.created_by_name,
      reason: entry.reason,
      method: entry.refund_method,
      refundCents: entry.refund_cents,
      items: entry.sale_return_items.map((item) => ({ saleItemId: item.sale_item_id, quantity: item.quantity })),
    })),
  };
}

/** A draft ready to resume. Null when it is not one the user can edit. */
export async function getDraft(id: string): Promise<Draft | null> {
  await requireUser();
  if (!saleIdSchema.safeParse(id).success) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sales")
    .select(
      "updated_at, discount_type, discount_value, customers(id, full_name, identification), sale_items(variant_id, position, quantity, discount_type, discount_value)",
    )
    .eq("id", id)
    .eq("status", "draft")
    .order("position", { referencedTable: "sale_items" })
    .maybeSingle();
  if (error) throw new Error("Could not read the draft", { cause: error });
  if (!data) return null;

  const variants = await cartVariants(
    supabase,
    data.sale_items.map((item) => item.variant_id),
    id,
  );
  const customer = data.customers;
  return {
    id,
    version: data.updated_at,
    customer: customer && {
      id: customer.id,
      fullName: customer.full_name,
      identification: customer.identification,
    },
    discount: toDiscount(data.discount_type, data.discount_value),
    lines: data.sale_items.map((item) => ({
      variant: variants.find((variant) => variant.variantId === item.variant_id)!,
      quantity: item.quantity,
      discount: toDiscount(item.discount_type, item.discount_value),
    })),
  };
}
