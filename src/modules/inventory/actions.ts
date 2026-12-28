"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/modules/auth/server";
import { failure, invalidInput, success, type ActionResult } from "@/shared/lib/action-result";
import { createClient } from "@/shared/supabase/server";
import { adjustFailure } from "./failures";
import { adjustStockSchema } from "./schemas";

const GENERIC_ERROR = "No se pudo completar la operación. Inténtalo de nuevo.";

export async function adjustStock(formData: FormData): Promise<ActionResult<{ onHand: number }>> {
  await requireAdmin();
  const parsed = adjustStockSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalidInput(parsed.error);
  const { variant_id, request_id, mode, quantity, reason } = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("adjust_stock", {
    p_variant_id: variant_id,
    p_mode: mode,
    p_quantity: quantity,
    p_reason: reason,
    p_request_id: request_id,
  });
  if (error?.message === "request_already_applied") {
    revalidatePath("/", "layout");
    return failure(
      `El ajuste anterior sí se guardó: quedaron ${error.details} unidades. Tus cambios no se aplicaron; cierra esta ventana y haz otro ajuste si hace falta.`,
    );
  }
  if (error) {
    const known = adjustFailure(error.message, error.details);
    if (!known) {
      console.error("adjustStock failed", error.code);
      return failure(GENERIC_ERROR);
    }
    // These mean the numbers on screen are out of date.
    if (error.message === "insufficient_stock" || error.message === "no_change") revalidatePath("/", "layout");
    return known;
  }
  revalidatePath("/", "layout");
  return success({ onHand: data });
}
