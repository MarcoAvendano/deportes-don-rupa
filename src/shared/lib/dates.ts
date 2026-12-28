const formatter = new Intl.DateTimeFormat("es-EC", {
  dateStyle: "medium",
  timeStyle: "short",
  // The server runs in UTC, so the store time zone has to be explicit.
  timeZone: process.env.NEXT_PUBLIC_STORE_TIME_ZONE ?? "America/Guayaquil",
});

export function formatDateTime(value: string): string {
  return formatter.format(new Date(value));
}
