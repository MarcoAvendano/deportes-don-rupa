export type NumericKind = "units" | "decimal";

const TYPABLE: Record<NumericKind, RegExp> = {
  units: /^[0-9]*$/,
  // Two decimals after a point or a comma, like `parseMoneyToCents`.
  decimal: /^[0-9]*(?:[.,][0-9]{0,2})?$/,
};

/**
 * Whether a field may hold this text while it is being typed. "12." is allowed on
 * the way to "12.5"; saving still parses the final text.
 */
export function isNumericText(kind: NumericKind, text: string): boolean {
  return TYPABLE[kind].test(text);
}
