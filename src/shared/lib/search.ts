export const PAGE_SIZE = 20;

const MAX_QUERY_LENGTH = 100;

const ACCENTS: Record<string, string> = { á: "a", é: "e", í: "i", ó: "o", ú: "u", ü: "u", ñ: "n" };

/** Mirrors `private.normalize_text`, which fills the `search_text` columns. */
export function normalizeSearch(value: string): string {
  return value
    .normalize("NFC")
    .trim()
    .toLowerCase()
    .replace(/[áéíóúüñ]/g, (letter) => ACCENTS[letter]);
}

/** The `ilike` pattern that finds `term` anywhere, taken literally. */
export function containsPattern(term: string): string {
  const escaped = normalizeSearch(term)
    .replace(/[\\%_]/g, "\\$&")
    // PostgREST turns `*` into `%` and has no escape for it: match one character instead.
    .replace(/\*/g, "_");
  return `%${escaped}%`;
}

/** Reads `?q=` from a page's search params. */
export function parseQuery(value: string | string[] | undefined): string {
  return typeof value === "string" ? value.trim().slice(0, MAX_QUERY_LENGTH) : "";
}

/** Reads `?page=`; anything that is not a positive whole number is page 1. */
export function parsePage(value: string | string[] | undefined): number {
  return typeof value === "string" && /^[1-9]\d{0,5}$/.test(value) ? Number(value) : 1;
}

/** Row offsets for `.range()`. */
export function pageRange(page: number): { from: number; to: number } {
  const from = (page - 1) * PAGE_SIZE;
  return { from, to: from + PAGE_SIZE - 1 };
}
