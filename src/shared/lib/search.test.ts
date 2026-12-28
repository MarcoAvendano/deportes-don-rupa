import { describe, expect, it } from "vitest";
import { containsPattern, normalizeSearch, pageRange, parsePage, parsePageSize, parseQuery } from "./search";

describe("normalizeSearch", () => {
  it("lower cases, trims and strips Spanish accents like the database", () => {
    expect(normalizeSearch("  ÁÉÍÓÚÜÑ áéíóúüñ Pérez ")).toBe("aeiouun aeiouun perez");
  });

  it("handles decomposed accents", () => {
    expect(normalizeSearch("Jose\u0301 Nun\u0303ez")).toBe("jose nunez");
  });
});

describe("containsPattern", () => {
  it("wraps the normalized term in wildcards", () => {
    expect(containsPattern("José")).toBe("%jose%");
  });

  it.each([
    ["100%", "%100\\%%"],
    ["a_b", "%a\\_b%"],
    ["a\\b", "%a\\\\b%"],
  ])("escapes %j", (term, pattern) => {
    expect(containsPattern(term)).toBe(pattern);
  });

  // PostgREST reads `*` as `%` and offers no way to escape it.
  it("never lets an asterisk match any length", () => {
    expect(containsPattern("a*b")).toBe("%a_b%");
  });
});

describe("parsePage", () => {
  it.each([
    ["1", 1],
    ["7", 7],
  ])("reads %j", (value, page) => {
    expect(parsePage(value)).toBe(page);
  });

  it.each([undefined, "", "0", "-2", "1.5", "abc", "1e3", "99999999999", ["2", "3"]])("treats %j as page 1", (value) => {
    expect(parsePage(value)).toBe(1);
  });
});

describe("parseQuery", () => {
  it("returns a trimmed, bounded term", () => {
    expect(parseQuery("  ana ")).toBe("ana");
    expect(parseQuery("a".repeat(500))).toHaveLength(100);
  });

  it.each([undefined, ["a", "b"]])("treats %j as empty", (value) => {
    expect(parseQuery(value)).toBe("");
  });
});

describe("pageRange", () => {
  it("returns inclusive row offsets", () => {
    expect(pageRange(1, 25)).toEqual({ from: 0, to: 24 });
    expect(pageRange(3, 10)).toEqual({ from: 20, to: 29 });
  });
});

describe("parsePageSize", () => {
  it.each([
    ["5", 5],
    ["10", 10],
    ["25", 25],
    ["50", 50],
  ])("accepts %j", (value, size) => {
    expect(parsePageSize(value)).toBe(size);
  });

  it.each([undefined, "", "0", "20", "1000", "abc", ["5", "10"]])("treats %j as 25", (value) => {
    expect(parsePageSize(value)).toBe(25);
  });
});
