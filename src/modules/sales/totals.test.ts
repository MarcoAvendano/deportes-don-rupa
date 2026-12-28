import { describe, expect, it } from "vitest";
import { calculateTotals, discountCents, discountToText, parseDiscount, type Discount } from "./totals";

const amount = (value: number): Discount => ({ type: "amount", value });
const percent = (value: number): Discount => ({ type: "percent", value });
const line = (unitPriceCents: number, quantity = 1, discount: Discount | null = null) => ({
  unitPriceCents,
  quantity,
  discount,
});
/** "gross-discount=total>net", as in the pgTAP suite. */
const lines = (result: ReturnType<typeof calculateTotals>) =>
  result.lines.map((l) => `${l.grossCents}-${l.discountCents}=${l.totalCents}>${l.netCents}`).join(" ");
const totals = (result: ReturnType<typeof calculateTotals>) =>
  `${result.subtotalCents}/${result.orderDiscountCents}/${result.totalCents}`;

describe("discountCents", () => {
  it("rounds percentages half up", () => {
    expect(discountCents(5, percent(5000))).toBe(3);
    expect(discountCents(1, percent(5000))).toBe(1);
    expect(discountCents(1, percent(4999))).toBe(0);
  });

  it("refuses what is above the base instead of clamping it", () => {
    expect(discountCents(1000, amount(1000))).toBe(1000);
    expect(discountCents(1000, amount(1001))).toBeNull();
    expect(discountCents(1000, percent(10001))).toBeNull();
    expect(discountCents(1000, amount(-1))).toBeNull();
    expect(discountCents(1000, amount(1.5))).toBeNull();
  });

  it("stays exact when the product passes the safe integer range", () => {
    expect(discountCents(1_999_999_998_000_001, percent(9999))).toBe(1_999_799_998_000_201);
  });
});

describe("calculateTotals", () => {
  it("allocates an uneven order discount so the nets add up", () => {
    const result = calculateTotals([line(1000), line(1000), line(1000)], amount(100));
    expect(lines(result)).toBe("1000-0=1000>967 1000-0=1000>967 1000-0=1000>966");
    expect(totals(result)).toBe("3000/100/2900");
  });

  it("allocates by cumulative rounding", () => {
    const result = calculateTotals([line(333), line(334), line(0), line(1)], percent(1000));
    expect(totals(result)).toBe("668/67/601");
    expect(lines(result)).toBe("333-0=333>300 334-0=334>301 0-0=0>0 1-0=1>0");
  });

  it("applies line discounts before the order discount", () => {
    const result = calculateTotals([line(1000, 2, amount(150)), line(500, 1, percent(1000))], percent(10000));
    expect(lines(result)).toBe("2000-150=1850>0 500-50=450>0");
    expect(totals(result)).toBe("2300/2300/0");
    expect(result.lineDiscountCents).toBe(200);
    expect(result.valid).toBe(true);
  });

  it("does not divide by a zero subtotal", () => {
    const result = calculateTotals([line(0)], percent(5000));
    expect(totals(result)).toBe("0/0/0");
    expect(result.lines[0].netCents).toBe(0);
  });

  it("flags discounts that cannot apply", () => {
    const result = calculateTotals([line(100, 1, amount(101))], amount(101));
    expect(result.lines[0].invalidDiscount).toBe(true);
    expect(result.invalidOrderDiscount).toBe(true);
    expect(result.valid).toBe(false);
    expect(totals(result)).toBe("100/0/100");
  });
});

describe("discount input", () => {
  it("reads money and percentages with two decimals", () => {
    expect(parseDiscount("amount", "")).toEqual({ discount: null, invalid: false });
    expect(parseDiscount("amount", "1,5")).toEqual({ discount: amount(150), invalid: false });
    expect(parseDiscount("percent", "12.5")).toEqual({ discount: percent(1250), invalid: false });
    expect(parseDiscount("percent", "100.01").invalid).toBe(true);
    expect(parseDiscount("amount", "-1").invalid).toBe(true);
  });

  it("writes a saved discount back", () => {
    expect(discountToText(amount(150))).toBe("1.50");
    expect(discountToText(percent(1250))).toBe("12.5");
    expect(discountToText(percent(1000))).toBe("10");
    expect(discountToText(null)).toBe("");
  });
});
