/** Money is always an integer number of USD cents; floats never touch it. */

/** Largest amount accepted by the database for a single value ($9,999,999.99). */
export const MAX_CENTS = 999_999_999;

const formatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

export function formatCents(cents: number): string {
  return formatter.format(cents / 100);
}

/** Parses user input such as "12.5" or "12,50". Returns null when invalid. */
export function parseMoneyToCents(input: string): number | null {
  const match = /^(\d{1,9})(?:[.,](\d{1,2}))?$/.exec(input.trim());
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return cents <= MAX_CENTS ? cents : null;
}

export function centsToInput(cents: number): string {
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
}
