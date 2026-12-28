import { describe, expect, it } from "vitest";
import { centsToInput, formatCents, parseMoneyToCents } from "./money";

describe("parseMoneyToCents", () => {
  it.each([
    ["0", 0],
    ["12", 1200],
    ["12.5", 1250],
    ["12.50", 1250],
    ["12,50", 1250],
    [" 19.99 ", 1999],
    ["1.15", 115],
  ])("parses %j as %i cents", (input, cents) => {
    expect(parseMoneyToCents(input)).toBe(cents);
  });

  it.each(["", "abc", "-1", "1.234", "1,234.50", "1e3", "99999999999"])(
    "rejects %j",
    (input) => {
      expect(parseMoneyToCents(input)).toBeNull();
    },
  );
});

describe("formatCents", () => {
  it("shows two decimals in dollars", () => {
    expect(formatCents(123456)).toBe("$1,234.56");
    expect(formatCents(0)).toBe("$0.00");
    expect(formatCents(-500)).toBe("-$5.00");
  });
});

describe("centsToInput", () => {
  it("round-trips through the parser", () => {
    expect(centsToInput(1905)).toBe("19.05");
    expect(parseMoneyToCents(centsToInput(1905))).toBe(1905);
  });
});
