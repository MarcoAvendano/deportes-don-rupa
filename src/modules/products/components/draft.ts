import { centsToInput, parseMoneyToCents } from "@/shared/lib/money";
import type { ProductPayload } from "../schemas";
import type { CatalogStatus, ImageItem, ProductDetail, VariantRow } from "../types";
import {
  buildVariants,
  DEFAULT_VARIANT_NAME,
  sameCombination,
  variantCombinations,
  type Combination,
} from "../variants";
import type { EditorOption } from "./option-fields";

/** What the editor holds. */
export type Draft = {
  name: string;
  sku: string;
  description: string;
  status: CatalogStatus;
  images: ImageItem[];
  options: EditorOption[];
  rows: VariantRow[];
  /** Rows no longer shown, so their data comes back with their combination. */
  stash: VariantRow[];
  /** Combinations removed by hand. */
  excluded: Combination[];
};

export function initialDraft(product?: ProductDetail): Draft {
  if (!product) {
    return {
      name: "",
      sku: "",
      description: "",
      status: "active",
      images: [],
      options: [],
      rows: buildVariants([], [], { sku: "", price: "", cost: "" }),
      stash: [],
      excluded: [],
    };
  }

  const options = product.options.map((option, index) => ({ key: `saved-${index}`, ...option }));
  const rows = product.variants.map((variant): VariantRow => {
    const values = Object.fromEntries(options.map((option, index) => [option.key, variant.optionValues[index]]));
    return {
      key: variant.id,
      id: variant.id,
      sku: variant.sku,
      name: variant.name,
      price: centsToInput(variant.priceCents),
      cost: centsToInput(variant.costCents),
      stock: "",
      status: variant.status,
      images: variant.images.map((path) => ({ path })),
      values,
      autoName: variant.name === (variant.optionValues.join(" / ") || DEFAULT_VARIANT_NAME),
      autoSku: false,
    };
  });
  return {
    name: product.name,
    sku: product.sku,
    description: product.description ?? "",
    status: product.status,
    images: product.images.map((path) => ({ path })),
    options,
    rows,
    stash: [],
    excluded: variantCombinations(options).filter(
      (combination) => !rows.some((row) => sameCombination(row.values, combination)),
    ),
  };
}

/** Applies a change to what decides which variants exist. */
export function rebuild(draft: Draft, changes: Partial<Pick<Draft, "sku" | "options" | "excluded">>): Draft {
  const next = { ...draft, ...changes };
  const known = [...draft.rows, ...draft.stash];
  const rows = buildVariants(next.options, known, {
    sku: next.sku,
    price: known[0]?.price ?? "",
    cost: known[0]?.cost ?? "",
    excluded: next.excluded,
  });
  const shown = new Set(rows.map((row) => row.key));
  return { ...next, rows, stash: known.filter((row) => !shown.has(row.key)) };
}

/** The options that are sent: an untouched one is dropped. */
export const filledOptions = (options: EditorOption[]) =>
  options.filter((option) => option.name.trim() || option.values.length);

/** Empty is none; anything but whole units fails validation with the field's message. */
const parseUnits = (text: string) => (/^\d{0,9}$/.test(text.trim()) ? Number(text) : -1);

/** Images not uploaded yet are sent as `pendingPath`. */
export function toPayload(draft: Draft, product: ProductDetail | undefined, pendingPath = ""): ProductPayload {
  const options = filledOptions(draft.options);
  const paths = (images: ImageItem[]) => images.map((image) => ("path" in image ? image.path : pendingPath));
  const withValues = options.filter((option) => option.values.length);
  return {
    id: product?.id,
    version: product?.version,
    name: draft.name,
    sku: draft.sku,
    description: draft.description,
    status: draft.status,
    images: paths(draft.images),
    options: options.map(({ name, values }) => ({ name, values })),
    variants: draft.rows.map((row) => ({
      id: row.id,
      sku: row.sku,
      name: row.name,
      // An invalid amount fails validation with the field's message.
      price_cents: parseMoneyToCents(row.price) ?? -1,
      cost_cents: parseMoneyToCents(row.cost) ?? -1,
      initial_stock: row.id ? undefined : parseUnits(row.stock),
      status: row.status,
      option_values: withValues.map((option) => row.values[option.key]),
      images: paths(row.images),
    })),
  };
}
