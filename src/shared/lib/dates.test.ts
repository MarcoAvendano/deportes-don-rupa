import { describe, expect, it } from "vitest";
import { formatDay, formatMonth, STORE_TIME_ZONE } from "./dates";

describe("calendar days", () => {
  it("do not shift with the time zone", () => {
    expect(STORE_TIME_ZONE).toBe("America/Guayaquil");
    expect(formatDay("2026-01-01")).toMatch(/^1 ene\.? 2026$/);
    expect(formatMonth("2026-01-01")).toMatch(/^ene\.? (de )?2026$/);
  });
});
