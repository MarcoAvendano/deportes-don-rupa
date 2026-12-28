import { describe, expect, it } from "vitest";
import { formatPercent, marginPct, percentChange, pointChange } from "./metrics";

describe("marginPct", () => {
  it("is the profit over the sales", () => {
    expect(marginPct(10000, 6000)).toBe(40);
    expect(marginPct(10000, 12000)).toBe(-20);
    expect(marginPct(10000, 0)).toBe(100);
  });

  it("does not exist without positive sales", () => {
    expect(marginPct(0, 0)).toBeNull();
    expect(marginPct(0, 500)).toBeNull();
    expect(marginPct(-1000, -600)).toBeNull();
  });
});

describe("percentChange", () => {
  it("compares with the previous period", () => {
    expect(percentChange(150, 100)).toBe(50);
    expect(percentChange(50, 100)).toBe(-50);
    expect(percentChange(0, 100)).toBe(-100);
  });

  it("keeps the direction when the previous value was negative", () => {
    expect(percentChange(100, -100)).toBe(200);
    expect(percentChange(-200, -100)).toBe(-100);
  });

  it("has nothing to compare with zero", () => {
    expect(percentChange(100, 0)).toBeNull();
    expect(percentChange(0, 0)).toBeNull();
  });
});

describe("pointChange", () => {
  it("subtracts margins, in percentage points", () => {
    expect(pointChange(40, 25)).toBe(15);
    expect(pointChange(-5, 5)).toBe(-10);
  });

  it("needs both margins", () => {
    expect(pointChange(null, 25)).toBeNull();
    expect(pointChange(40, null)).toBeNull();
  });
});

describe("formatPercent", () => {
  it("shows one decimal, without a negative zero", () => {
    expect(formatPercent(40)).toBe("40.0%");
    expect(formatPercent(-12.345)).toBe("-12.3%");
    expect(formatPercent(-0.01)).toBe("0.0%");
    expect(formatPercent(null)).toBe("—");
  });
});
