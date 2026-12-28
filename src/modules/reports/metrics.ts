/** The profit over the sales, in percent. There is no margin without positive sales. */
export function marginPct(salesCents: number, costCents: number): number | null {
  return salesCents > 0 ? ((salesCents - costCents) / salesCents) * 100 : null;
}

/** Change against the previous period, in percent. Null when there is nothing to compare with. */
export function percentChange(current: number, previous: number): number | null {
  return previous === 0 ? null : ((current - previous) / Math.abs(previous)) * 100;
}

/** Change between two percentages, in percentage points. */
export function pointChange(current: number | null, previous: number | null): number | null {
  return current === null || previous === null ? null : current - previous;
}

/** One decimal, never "-0.0". */
export const roundPct = (value: number) => Math.round(value * 10) / 10 || 0;

export function formatPercent(value: number | null): string {
  return value === null ? "—" : `${roundPct(value).toFixed(1)}%`;
}
