import { z } from "zod";
import type { AdjustMode } from "./types";

/** Must match `adjust_stock`. */
export const MAX_QUANTITY = 1_000_000;
export const MAX_REASON_LENGTH = 200;

const WHOLE_NUMBER = /^\d+$/;

function quantityProblem(mode: AdjustMode, quantity: number): string | null {
  if (quantity > MAX_QUANTITY) return `El máximo es ${MAX_QUANTITY}.`;
  if (mode !== "count" && quantity === 0) return "La cantidad debe ser mayor que cero.";
  return null;
}

export const adjustStockSchema = z
  .object({
    variant_id: z.uuid(),
    /** One per opened dialog, so a retry cannot adjust twice. */
    request_id: z.uuid(),
    mode: z.enum(["increase", "decrease", "count"]),
    quantity: z.string().trim().regex(WHOLE_NUMBER, "Ingresa un número entero.").transform(Number),
    reason: z
      .string()
      .trim()
      .normalize("NFC")
      .min(1, "Ingresa el motivo.")
      .max(MAX_REASON_LENGTH, "El motivo es demasiado largo."),
  })
  .superRefine(({ mode, quantity }, context) => {
    const message = quantityProblem(mode, quantity);
    if (message) context.addIssue({ code: "custom", path: ["quantity"], message });
  });

/** The stock that saving would leave, and why the database would refuse it. Null while incomplete. */
export function previewAdjustment(mode: AdjustMode, input: string, level: { onHand: number; reserved: number }) {
  const text = input.trim();
  const quantity = Number(text);
  if (!WHOLE_NUMBER.test(text) || quantityProblem(mode, quantity)) return null;

  const onHand =
    mode === "count" ? quantity : mode === "increase" ? level.onHand + quantity : level.onHand - quantity;
  const problem =
    onHand === level.onHand
      ? ("no_change" as const)
      : onHand < level.reserved
        ? ("insufficient_stock" as const)
        : null;
  return { onHand, problem };
}

export const movementTypeSchema = z.enum(["adjustment", "sale", "void", "return"]);
