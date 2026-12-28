import type { ImageItem, VariantRow } from "./types";

export type { VariantRow };

export type OptionInput = { key: string; values: string[] };
/** One value per option, by option key. */
export type Combination = Record<string, string>;

export type VariantDefaults = {
  /** The product SKU. */
  sku: string;
  price: string;
  cost: string;
  /** Combinations the user removed by hand. */
  excluded?: Combination[];
};

export const MAX_SKU_LENGTH = 64;
export const DEFAULT_VARIANT_NAME = "Única";

/** The cartesian product of the option values; `[{}]` without options. */
export function variantCombinations(options: OptionInput[]): Combination[] {
  return options
    .filter((option) => option.values.length > 0)
    .reduce<Combination[]>(
      (combinations, option) =>
        combinations.flatMap((combination) => option.values.map((value) => ({ ...combination, [option.key]: value }))),
      [{}],
    );
}

const same = (a: string | undefined, b: string | undefined) => a?.toLowerCase() === b?.toLowerCase();

/** Every value of `part` is also in `whole`. */
const isWithin = (part: Combination, whole: Combination) =>
  Object.entries(part).every(([key, value]) => same(whole[key], value));

export const sameCombination = (a: Combination, b: Combination) =>
  Object.keys(a).length === Object.keys(b).length && isWithin(a, b);

/** A removed combination stays removed when an option is added to it. */
export const isExcluded = (combination: Combination, excluded: Combination[]) =>
  excluded.some((removed) => Object.keys(removed).length > 0 && isWithin(removed, combination));

const skuPart = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(/[^A-Z0-9.]+/g, "-")
    .replace(/^-+|-+$/g, "");

/** A SKU not in `taken` (lower case), or empty while the product has none. */
export function deriveSku(productSku: string, values: string[], taken: Set<string>): string {
  const sku = productSku.trim();
  if (!sku) return "";
  if (values.length === 0) return sku;
  const base = [sku.toUpperCase(), ...values.map(skuPart).filter(Boolean)].join("-");
  let candidate = base.slice(0, MAX_SKU_LENGTH);
  for (let number = 2; taken.has(candidate.toLowerCase()); number++) {
    candidate = `${base.slice(0, MAX_SKU_LENGTH - `-${number}`.length)}-${number}`;
  }
  return candidate;
}

/**
 * The variant rows for `options`. Rows of `currentVariants` are kept, earlier ones
 * first, when their combination still exists or only gained or lost an option.
 */
export function buildVariants<Image = ImageItem>(
  options: OptionInput[],
  currentVariants: VariantRow<Image>[],
  defaults: VariantDefaults,
): VariantRow<Image>[] {
  const active = options.filter((option) => option.values.length > 0);
  const combinations = variantCombinations(active).filter(
    (combination) => !isExcluded(combination, defaults.excluded ?? []),
  );

  const claimed: (VariantRow<Image> | undefined)[] = [];
  const used = new Set<VariantRow<Image>>();
  const claim = (matches: (row: Combination, combination: Combination) => boolean) => {
    combinations.forEach((combination, index) => {
      if (claimed[index]) return;
      const row = currentVariants.find((candidate) => !used.has(candidate) && matches(candidate.values, combination));
      if (!row) return;
      used.add(row);
      claimed[index] = row;
    });
  };
  claim(sameCombination);
  claim((row, combination) => {
    const shared = Object.keys(row).some((key) => key in combination);
    return shared && (isWithin(row, combination) || isWithin(combination, row));
  });

  const taken = new Set(
    claimed.flatMap((row) => (row && (row.id || !row.autoSku) ? [row.sku.trim().toLowerCase()] : [])),
  );
  const keys = new Set(claimed.flatMap((row) => (row ? [row.key] : [])));

  return combinations.map((values, index) => {
    const row = claimed[index];
    const parts = active.map((option) => values[option.key]);
    const name = parts.join(" / ") || DEFAULT_VARIANT_NAME;

    let sku = row?.sku;
    if (!row || (row.autoSku && !row.id)) {
      sku = deriveSku(defaults.sku, parts, taken);
      taken.add(sku.toLowerCase());
    }

    if (row) return { ...row, values, sku: sku!, name: row.autoName ? name : row.name };

    let key = JSON.stringify(values);
    while (keys.has(key)) key += "+";
    keys.add(key);
    return {
      key,
      sku: sku!,
      name,
      price: defaults.price,
      cost: defaults.cost,
      // Not a default: copying it would multiply the units.
      stock: "",
      status: "active",
      images: [],
      values,
      autoName: true,
      autoSku: true,
    };
  });
}
