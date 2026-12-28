"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin, requireUser } from "@/modules/auth/server";
import { failure, success, type ActionResult } from "@/shared/lib/action-result";
import { containsPattern } from "@/shared/lib/search";
import { createClient } from "@/shared/supabase/server";
import { CATALOG_COLUMNS, cartVariants, heldLines, toCartVariant } from "./catalog";
import { formatCents } from "@/shared/lib/money";
import { saleFailure } from "./failures";
import {
  expectedTotalSchema,
  isSameSale,
  paymentSchema,
  returnSchema,
  saleIdSchema,
  saleSchema,
  searchTermSchema,
  variantIdsSchema,
  voidSchema,
  type PaymentInput,
  type ReturnInput,
  type SaleInput,
  type VoidInput,
} from "./schemas";
import type { CartVariant, ConfirmedSale } from "./types";

const GENERIC_ERROR = "No se pudo completar la operación. Inténtalo de nuevo.";
const SEARCH_LIMIT = 24;

export type SaleResult<T> = { ok: true; data: T } | { ok: false; code: string; error: string };

type Client = Awaited<ReturnType<typeof createClient>>;

function invalid(message?: string): SaleResult<never> {
  return { ok: false, code: "invalid_payload", error: message ?? "Revisa los datos de la venta." };
}

/** Active variants matching the term; an exact SKU, what a scanner types, comes first. */
export async function searchCatalog(term: string, saleId: string | null = null): Promise<CartVariant[]> {
  await requireUser();
  const parsed = searchTermSchema.safeParse(term);
  if (!parsed.success) return [];
  const supabase = await createClient();
  const active = () =>
    supabase.from("variant_catalog").select(CATALOG_COLUMNS).eq("variant_status", "active").eq("product_status", "active");

  let matches = active();
  // Without a term, offer what can be sold right away.
  matches = parsed.data ? matches.ilike("search_text", containsPattern(parsed.data)) : matches.gt("available", 0);
  const [held, exact, found] = await Promise.all([
    heldLines(supabase, saleIdSchema.safeParse(saleId).data ?? null),
    // Without wildcards `ilike` is equality ignoring case.
    parsed.data ? active().ilike("sku", parsed.data.replace(/[\\%_]/g, "\\$&").replace(/\*/g, "_")) : null,
    matches.order("product_name").order("variant_name").order("variant_id").limit(SEARCH_LIMIT),
  ]);
  const error = exact?.error ?? found.error;
  if (error) throw new Error("Could not search the catalog", { cause: error });

  const first = exact?.data ?? [];
  const rows = [...first, ...found.data!.filter((row) => !first.some((other) => other.variant_id === row.variant_id))];
  return rows.slice(0, SEARCH_LIMIT).map((row) => toCartVariant(row, held));
}

/** The current price and stock of the variants in a cart. */
export async function refreshCart(variantIds: string[], saleId: string | null): Promise<CartVariant[]> {
  await requireUser();
  const ids = variantIdsSchema.safeParse(variantIds);
  if (!ids.success || ids.data.length === 0) return [];
  return cartVariants(await createClient(), ids.data, saleIdSchema.safeParse(saleId).data ?? null);
}

/**
 * The outcome of a request for a sale already confirmed, since the answer to an
 * earlier try may have been lost. Null when it is not confirmed.
 */
async function confirmedSale(
  supabase: Client,
  sale: SaleInput,
  payment?: PaymentInput,
): Promise<SaleResult<ConfirmedSale> | null> {
  // RLS only returns it to its seller or an administrator.
  const { data, error } = await supabase
    .from("sales")
    .select(
      "number, total_cents, change_cents, customer_id, discount_type, discount_value, payment_method, received_cents, transfer_reference, sale_items(variant_id, quantity, discount_type, discount_value)",
    )
    .eq("id", sale.id)
    // Voided since: it was sold all the same.
    .in("status", ["confirmed", "voided"])
    .maybeSingle();
  if (error) throw new Error("Could not read the sale", { cause: error });
  if (!data) return null;
  if (!isSameSale(data, sale, payment)) {
    const error = `Este carrito ya se registró como venta #${data.number} por ${formatCents(data.total_cents)}, antes de tus últimos cambios. Los cambios no se cobraron.`;
    return { ok: false, code: "already_confirmed", error };
  }
  return {
    ok: true,
    data: { id: sale.id, number: data.number!, totalCents: data.total_cents, changeCents: data.change_cents },
  };
}

function rejected(action: string, error: { message: string; details: string; code: string }): SaleResult<never> {
  const message = saleFailure(error.message, error.details);
  if (!message) {
    console.error(`${action} failed`, error.code);
    return { ok: false, code: "unknown", error: GENERIC_ERROR };
  }
  // A confirmed or voided sale is handled before: what is left was cancelled.
  if (error.message === "sale_not_draft") return { ok: false, code: error.message, error: "Ese borrador ya se canceló." };
  return { ok: false, code: error.message, error: message };
}

export async function saveDraft(sale: SaleInput): Promise<SaleResult<{ confirmed: ConfirmedSale | null }>> {
  await requireUser();
  const parsed = saleSchema.safeParse(sale);
  if (!parsed.success) return invalid(parsed.error.issues[0]?.message);

  const supabase = await createClient();
  const { error } = await supabase.rpc("save_sale_draft", { payload: parsed.data });
  if (error) {
    const confirmed = error.message === "sale_not_draft" ? await confirmedSale(supabase, parsed.data) : null;
    if (!confirmed) return rejected("saveDraft", error);
    revalidatePath("/", "layout");
    return confirmed.ok ? { ok: true, data: { confirmed: confirmed.data } } : confirmed;
  }
  revalidatePath("/", "layout");
  return { ok: true, data: { confirmed: null } };
}

export async function checkout(
  sale: SaleInput,
  payment: PaymentInput,
  expectedTotalCents: number,
): Promise<SaleResult<ConfirmedSale>> {
  await requireUser();
  const parsedSale = saleSchema.safeParse(sale);
  const parsedPayment = paymentSchema.safeParse(payment);
  const total = expectedTotalSchema.safeParse(expectedTotalCents);
  const problem = parsedSale.error ?? parsedPayment.error ?? total.error;
  if (problem) return invalid(problem.issues[0]?.message);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("checkout_sale", {
    payload: parsedSale.data!,
    payment: parsedPayment.data!,
    expected_total_cents: total.data!,
  });
  if (error) {
    const confirmed =
      error.message === "sale_not_draft"
        ? await confirmedSale(supabase, parsedSale.data!, parsedPayment.data!)
        : null;
    if (!confirmed) return rejected("checkout", error);
    revalidatePath("/", "layout");
    return confirmed;
  }
  revalidatePath("/", "layout");
  const result = data as { id: string; number: number; total_cents: number; change_cents: number | null };
  return {
    ok: true,
    data: { id: result.id, number: result.number, totalCents: result.total_cents, changeCents: result.change_cents },
  };
}

export async function cancelDraft(saleId: string): Promise<ActionResult> {
  await requireUser();
  const parsed = saleIdSchema.safeParse(saleId);
  if (!parsed.success) return failure("No se encontró la venta.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_sale_draft", { p_sale_id: parsed.data });
  if (error) {
    const message = saleFailure(error.message, error.details);
    if (!message) console.error("cancelDraft failed", error.code);
    // The list on screen is out of date.
    else revalidatePath("/", "layout");
    return failure(message ?? GENERIC_ERROR);
  }
  revalidatePath("/", "layout");
  return success();
}

/** Errors after which the sale on screen is out of date. */
const STALE_SALE = ["sale_not_confirmed", "excess_quantity", "nothing_to_return"];

function refunded(
  action: string,
  data: unknown,
  error: { message: string; details: string; code: string } | null,
): SaleResult<{ refundCents: number }> {
  if (error) {
    if (STALE_SALE.includes(error.message)) revalidatePath("/", "layout");
    return rejected(action, error);
  }
  revalidatePath("/", "layout");
  return { ok: true, data: { refundCents: (data as { refund_cents: number }).refund_cents } };
}

export async function returnItems(input: ReturnInput): Promise<SaleResult<{ refundCents: number }>> {
  await requireAdmin();
  const parsed = returnSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues[0]?.message);
  const { id, sale_id, reason, refund_method, items } = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("return_sale_items", {
    p_return_id: id,
    p_sale_id: sale_id,
    items,
    p_reason: reason,
    p_refund_method: refund_method,
  });
  return refunded("returnItems", data, error);
}

export async function voidSale(input: VoidInput): Promise<SaleResult<{ refundCents: number }>> {
  await requireAdmin();
  const parsed = voidSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues[0]?.message);
  const { id, sale_id, reason, refund_method } = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("void_sale", {
    p_return_id: id,
    p_sale_id: sale_id,
    p_reason: reason,
    p_refund_method: refund_method,
  });
  return refunded("voidSale", data, error);
}
