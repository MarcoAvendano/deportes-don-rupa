import { centsToInput, parseMoneyToCents } from "@/shared/lib/money";

/** Cents for `amount`, basis points (0..10000) for `percent`. */
export type Discount = { type: "amount" | "percent"; value: number };

export const MAX_BASIS_POINTS = 10_000;

/**
 * The rules of `private.apply_discount`. Null when the discount cannot apply to `base`:
 * it is never clamped. BigInt because the products exceed the safe integer range.
 */
export function discountCents(base: number, discount: Discount | null): number | null {
  if (!discount) return 0;
  const { type, value } = discount;
  const max = type === "percent" ? MAX_BASIS_POINTS : base;
  if (!Number.isInteger(value) || value < 0 || value > max) return null;
  if (type === "amount") return value;
  return Number((BigInt(base) * BigInt(value) + BigInt(5000)) / BigInt(MAX_BASIS_POINTS));
}

type Line = { unitPriceCents: number; quantity: number; discount: Discount | null };

/** A preview of what `private.write_sale_draft` will store; the database recalculates everything. */
export function calculateTotals(input: Line[], orderDiscount: Discount | null) {
  const priced = input.map(({ unitPriceCents, quantity, discount }) => {
    const grossCents = unitPriceCents * quantity;
    const reduction = discountCents(grossCents, discount);
    return {
      grossCents,
      discountCents: reduction ?? 0,
      totalCents: grossCents - (reduction ?? 0),
      invalidDiscount: reduction === null,
    };
  });
  const subtotalCents = priced.reduce((sum, line) => sum + line.totalCents, 0);
  const orderReduction = discountCents(subtotalCents, orderDiscount);
  const orderDiscountCents = orderReduction ?? 0;

  // Cumulative rounding, so the shares of the order discount add up to it exactly.
  const share = (running: number) =>
    subtotalCents === 0 ? 0 : Number((BigInt(orderDiscountCents) * BigInt(running)) / BigInt(subtotalCents));
  let running = 0;
  const lines = priced.map((line) => {
    const before = share(running);
    running += line.totalCents;
    return { ...line, netCents: line.totalCents - (share(running) - before) };
  });

  const invalidOrderDiscount = orderReduction === null;
  return {
    lines,
    subtotalCents,
    lineDiscountCents: lines.reduce((sum, line) => sum + line.discountCents, 0),
    orderDiscountCents,
    totalCents: subtotalCents - orderDiscountCents,
    invalidOrderDiscount,
    valid: !invalidOrderDiscount && !lines.some((line) => line.invalidDiscount),
  };
}

/** Reads a discount field. Money and percentages share the format: two decimals. */
export function parseDiscount(type: Discount["type"], text: string): { discount: Discount | null; invalid: boolean } {
  if (!text.trim()) return { discount: null, invalid: false };
  // Hundredths of a percent are basis points.
  const value = parseMoneyToCents(text);
  if (value === null || (type === "percent" && value > MAX_BASIS_POINTS)) return { discount: null, invalid: true };
  return { discount: { type, value }, invalid: false };
}

export function discountToText(discount: Discount | null): string {
  if (!discount) return "";
  const text = centsToInput(discount.value);
  return discount.type === "amount" ? text : text.replace(/\.?0+$/, "");
}
