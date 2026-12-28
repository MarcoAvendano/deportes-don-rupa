import { describe, expect, it } from "vitest";
import { refundFor, returnedState, saleStatusLabel } from "./returns";

const line = (netCents: number, quantity: number, returnedQuantity = 0, refundedCents = 0) => ({
  netCents,
  quantity,
  returnedQuantity,
  refundedCents,
});

/** Returns `steps` one after another, as the database would record them. */
function refunds(netCents: number, quantity: number, steps: number[]) {
  let current = line(netCents, quantity);
  return steps.map((units) => {
    const refund = refundFor(current, units)!;
    current = line(netCents, quantity, current.returnedQuantity + units, current.refundedCents + refund);
    return refund;
  });
}

// The cases of `supabase/tests/06_returns.test.sql`.
describe("refundFor", () => {
  it("prorates the net of a discounted line", () => {
    expect(refundFor(line(2925, 3), 1)).toBe(975);
    expect(refundFor(line(2925, 3, 1, 975), 2)).toBe(1950);
  });

  it("rounds cumulatively, so a full return refunds exactly the net", () => {
    expect(refunds(1331, 7, [1, 2, 3, 1])).toEqual([190, 380, 570, 191]);
  });

  it("refunds nothing for a free line or for no units", () => {
    expect(refundFor(line(0, 2), 1)).toBe(0);
    expect(refundFor(line(100, 2), 0)).toBe(0);
  });

  it("stays exact past the safe integer range of the product", () => {
    expect(refundFor(line(9_000_000_000_000_001, 10_000), 10_000)).toBe(9_000_000_000_000_001);
  });

  it("has no refund for more units than are left, or for a fraction", () => {
    expect(refundFor(line(100, 2, 1, 50), 2)).toBeNull();
    expect(refundFor(line(100, 2), -1)).toBeNull();
    expect(refundFor(line(100, 2), 1.5)).toBeNull();
  });
});

describe("saleStatusLabel", () => {
  it("tells partial and full returns apart", () => {
    expect(saleStatusLabel("confirmed", "none")).toBe("Confirmada");
    expect(saleStatusLabel("confirmed", "partial")).toBe("Devolución parcial");
    expect(saleStatusLabel("confirmed", "full")).toBe("Devuelta");
    expect(saleStatusLabel("voided", "full")).toBe("Anulada");
    expect(saleStatusLabel("draft", "none")).toBe("Borrador");
    expect(saleStatusLabel("cancelled", "none")).toBe("Cancelada");
  });

  it("derives the state from what came back", () => {
    expect(returnedState(false, false)).toBe("none");
    expect(returnedState(true, false)).toBe("partial");
    expect(returnedState(true, true)).toBe("full");
  });
});
