// The server runs in UTC, so the store time zone has to be explicit.
export const STORE_TIME_ZONE = process.env.NEXT_PUBLIC_STORE_TIME_ZONE || "America/Guayaquil";
const timeZone = STORE_TIME_ZONE;
const formatter = new Intl.DateTimeFormat("es-EC", { dateStyle: "medium", timeStyle: "short", timeZone });
const dateFormatter = new Intl.DateTimeFormat("es-EC", { dateStyle: "medium", timeZone });

export function formatDateTime(value: string): string {
  return formatter.format(new Date(value));
}

export function formatDate(value: string): string {
  return dateFormatter.format(new Date(value));
}

// A calendar day (YYYY-MM-DD) is read and written in UTC, so no time zone can move it.
const dayFormatter = new Intl.DateTimeFormat("es-EC", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const shortDayFormatter = new Intl.DateTimeFormat("es-EC", { day: "numeric", month: "short", timeZone: "UTC" });
const monthFormatter = new Intl.DateTimeFormat("es-EC", { month: "short", year: "numeric", timeZone: "UTC" });

export const formatDay = (day: string) => dayFormatter.format(new Date(day));
export const formatShortDay = (day: string) => shortDayFormatter.format(new Date(day));
export const formatMonth = (day: string) => monthFormatter.format(new Date(day));
