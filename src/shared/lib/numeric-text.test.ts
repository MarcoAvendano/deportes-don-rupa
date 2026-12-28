import { describe, expect, it } from "vitest";
import { isNumericText } from "./numeric-text";

describe("isNumericText", () => {
  it.each(["", "0", "12", "007"])("lets units be typed as %j", (text) => {
    expect(isNumericText("units", text)).toBe(true);
  });

  it.each(["a", "1a", "1.5", "1,5", "-1", "+1", "1e3", "1 2", "$1", "٣"])("rejects %j as units", (text) => {
    expect(isNumericText("units", text)).toBe(false);
  });

  // Includes the steps in between, such as "12." on the way to "12.5".
  it.each(["", "0", "12", "12.", "12.5", "12,50", ".5"])("lets an amount be typed as %j", (text) => {
    expect(isNumericText("decimal", text)).toBe(true);
  });

  it.each(["a", "12.505", "1.2.3", "1,234.50", "-1", "1e3", "$1", "1 2"])("rejects %j as an amount", (text) => {
    expect(isNumericText("decimal", text)).toBe(false);
  });
});
