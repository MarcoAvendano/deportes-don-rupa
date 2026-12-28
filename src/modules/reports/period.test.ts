import { describe, expect, it } from "vitest";
import { daysIn, parsePeriod } from "./period";

const zone = "America/Guayaquil";
// 22:00 of 28 February in Guayaquil, already March in UTC.
const now = new Date("2026-03-01T03:00:00Z");
const parse = (params: Record<string, string | string[] | undefined>, at = now) => parsePeriod(params, at, zone);
const fallback = { key: "30d", from: "2026-01-30", to: "2026-02-28" };

describe("parsePeriod", () => {
  it("defaults to the last 30 days, today included, in the store time zone", () => {
    expect(parse({})).toEqual(fallback);
    expect(parse({ period: "30d" })).toEqual(fallback);
    expect(daysIn(fallback)).toBe(30);
  });

  it("reads today, 7 days and this month", () => {
    expect(parse({ period: "today" })).toEqual({ key: "today", from: "2026-02-28", to: "2026-02-28" });
    expect(parse({ period: "7d" })).toEqual({ key: "7d", from: "2026-02-22", to: "2026-02-28" });
    expect(parse({ period: "month" })).toEqual({ key: "month", from: "2026-02-01", to: "2026-02-28" });
  });

  it("changes day and month at midnight of the store, not of UTC", () => {
    expect(parse({ period: "month" }, new Date("2026-03-01T04:59:59Z")).to).toBe("2026-02-28");
    expect(parse({ period: "month" }, new Date("2026-03-01T05:00:00Z"))).toEqual({
      key: "month",
      from: "2026-03-01",
      to: "2026-03-01",
    });
  });

  it("reads a custom range, of one day or of the longest span", () => {
    expect(parse({ period: "custom", from: "2025-12-31", to: "2026-01-01" })).toEqual({
      key: "custom",
      from: "2025-12-31",
      to: "2026-01-01",
    });
    expect(parse({ period: "custom", from: "2024-02-29", to: "2024-02-29" }).key).toBe("custom");
    // 1100 days apart is the most the database takes.
    expect(parse({ period: "custom", from: "2023-01-01", to: "2026-01-05" }).key).toBe("custom");
  });

  it.each([
    ["an unknown period", { period: "year" }],
    ["a repeated period", { period: ["7d", "today"] }],
    ["a missing end", { period: "custom", from: "2026-01-01" }],
    ["a missing start", { period: "custom", to: "2026-01-01" }],
    ["a reversed range", { period: "custom", from: "2026-01-02", to: "2026-01-01" }],
    ["an impossible day", { period: "custom", from: "2026-02-30", to: "2026-03-02" }],
    ["another format", { period: "custom", from: "1/2/2026", to: "2026-03-02" }],
    ["year zero", { period: "custom", from: "0000-01-01", to: "0000-01-02" }],
    ["a span over 1100 days", { period: "custom", from: "2023-01-01", to: "2026-01-06" }],
  ])("falls back to 30 days on %s", (_name, params) => {
    expect(parse(params)).toMatchObject(fallback);
  });

  it("says when the range somebody chose was not used", () => {
    expect(parse({ period: "custom", from: "2026-01-02", to: "2026-01-01" }).rejected).toBe(true);
    expect(parse({ period: "custom", from: "2023-01-01", to: "2026-01-06" }).rejected).toBe(true);
    expect(parse({ period: "custom", from: "2026-01-01", to: "2026-01-02" }).rejected).toBeUndefined();
    expect(parse({}).rejected).toBeUndefined();
  });
});
