// The server runs in UTC, so the store time zone has to be explicit.
const timeZone = process.env.NEXT_PUBLIC_STORE_TIME_ZONE || "America/Guayaquil";
const formatter = new Intl.DateTimeFormat("es-EC", { dateStyle: "medium", timeStyle: "short", timeZone });
const dateFormatter = new Intl.DateTimeFormat("es-EC", { dateStyle: "medium", timeZone });

export function formatDateTime(value: string): string {
  return formatter.format(new Date(value));
}

export function formatDate(value: string): string {
  return dateFormatter.format(new Date(value));
}
