export const PERIOD_KEYS = ["today", "7d", "30d", "month", "custom"] as const;
export type PeriodKey = (typeof PERIOD_KEYS)[number];

/** Calendar days of the store, both included, as `YYYY-MM-DD`. */
export type Period = {
  key: PeriodKey;
  from: string;
  to: string;
  /** Somebody chose a range that cannot be used, so this is not what they asked for. */
  rejected?: true;
};

/** The most days `from` and `to` can be apart; the database refuses more. */
const MAX_SPAN = 1100;
const DAY_MS = 86_400_000;

// Days are handled as UTC midnights, where every day lasts the same.
const toTime = (day: string) => Date.parse(`${day}T00:00:00Z`);
const toDay = (time: number) => new Date(time).toISOString().slice(0, 10);

function isDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const time = toTime(value);
  // "2026-02-30" parses, but as another day.
  return !Number.isNaN(time) && toDay(time) === value;
}

/** How many calendar days the range covers. */
export const daysIn = ({ from, to }: { from: string; to: string }) => (toTime(to) - toTime(from)) / DAY_MS + 1;

function today(now: Date, timeZone: string): string {
  // The Canadian English format is YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone }).format(now);
}

/** Reads the period of the URL. Anything that cannot be used means the last 30 days. */
export function parsePeriod(
  params: { period?: string | string[]; from?: string | string[]; to?: string | string[] },
  now: Date,
  timeZone: string,
): Period {
  const to = today(now, timeZone);
  const last = (days: number) => toDay(toTime(to) - (days - 1) * DAY_MS);

  switch (params.period) {
    case "today":
      return { key: "today", from: to, to };
    case "7d":
      return { key: "7d", from: last(7), to };
    case "month":
      return { key: "month", from: `${to.slice(0, 7)}-01`, to };
    case "custom": {
      const range = { from: params.from, to: params.to };
      if (isDay(range.from) && isDay(range.to)) {
        const span = daysIn({ from: range.from, to: range.to }) - 1;
        if (span >= 0 && span <= MAX_SPAN) return { key: "custom", from: range.from, to: range.to };
      }
      return { key: "30d", from: last(30), to, rejected: true };
    }
  }
  return { key: "30d", from: last(30), to };
}
