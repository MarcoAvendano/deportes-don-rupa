import { describe, expect, it } from "vitest";
import { buildVariants, deriveSku, variantCombinations, type OptionInput, type VariantRow } from "./variants";

const talla = (...values: string[]): OptionInput => ({ key: "talla", values });
const color = (...values: string[]): OptionInput => ({ key: "color", values });
const defaults = { sku: "CAM", price: "10.00", cost: "6.00" };

const saved = (values: Record<string, string>, extra: Partial<VariantRow> = {}): VariantRow => ({
  key: JSON.stringify(values),
  id: `id-${Object.values(values).join("-")}`,
  sku: `OLD-${Object.values(values).join("-")}`,
  name: Object.values(values).join(" / "),
  price: "20.00",
  cost: "12.00",
  status: "inactive",
  stock: "",
  images: [{ path: "products/a.png" }],
  values,
  autoName: true,
  autoSku: false,
  ...extra,
});

describe("variantCombinations", () => {
  it("is the cartesian product, first option outermost", () => {
    expect(variantCombinations([talla("31", "32"), color("Rojo", "Azul")])).toEqual([
      { talla: "31", color: "Rojo" },
      { talla: "31", color: "Azul" },
      { talla: "32", color: "Rojo" },
      { talla: "32", color: "Azul" },
    ]);
  });

  it("ignores options without values", () => {
    expect(variantCombinations([talla("31"), color()])).toEqual([{ talla: "31" }]);
    expect(variantCombinations([])).toEqual([{}]);
  });
});

describe("deriveSku", () => {
  it("joins the product SKU and the values in upper case without accents", () => {
    expect(deriveSku("cam-1", ["Niño", "Azul marino", "8.5"], new Set())).toBe("CAM-1-NINO-AZUL-MARINO-8.5");
  });

  it("is unique ignoring case and fits the column", () => {
    expect(deriveSku("CAM", ["a"], new Set(["cam-a", "cam-a-2"]))).toBe("CAM-A-3");
    const long = deriveSku("x".repeat(64), ["rojo"], new Set(["x".repeat(64)]));
    expect(long).toHaveLength(64);
    expect(long.endsWith("-2")).toBe(true);
  });

  it("is empty until the product has a SKU", () => {
    expect(deriveSku("  ", ["31"], new Set())).toBe("");
  });
});

describe("buildVariants", () => {
  it("never copies initial stock to generated rows, and keeps what was typed", () => {
    const single = { ...saved({}, { id: undefined }), stock: "9" };
    expect(buildVariants([talla("31", "32")], [single], defaults).map((row) => row.stock)).toEqual(["", ""]);
    const typed = { ...saved({ talla: "31" }, { id: undefined }), stock: "5" };
    expect(buildVariants([talla("31", "32")], [typed], defaults).map((row) => row.stock)).toEqual(["5", ""]);
  });

  it("creates one row per combination with derived data and the defaults", () => {
    const rows = buildVariants([talla("31"), color("Rojo")], [], defaults);
    expect(rows).toMatchObject([
      { name: "31 / Rojo", sku: "CAM-31-ROJO", price: "10.00", cost: "6.00", status: "active", images: [] },
    ]);
    expect(rows[0].id).toBeUndefined();
  });

  it("creates the default variant without options, reusing the product SKU", () => {
    expect(buildVariants([], [], defaults)).toMatchObject([{ name: "Única", sku: "CAM", values: {} }]);
  });

  it("keeps the rows of combinations that still exist", () => {
    const old = saved({ talla: "31" }, { name: "Edited", autoName: false });
    const rows = buildVariants([talla("32", "31")], [old], defaults);
    expect(rows.map((row) => row.name)).toEqual(["32", "Edited"]);
    expect(rows[1]).toEqual(old);
  });

  it("drops rows whose value is gone", () => {
    const rows = buildVariants([talla("32")], [saved({ talla: "31" }), saved({ talla: "32" })], defaults);
    expect(rows.map((row) => row.id)).toEqual(["id-32"]);
  });

  it("extends a row when an option is added, once", () => {
    const rows = buildVariants([talla("31"), color("Rojo", "Azul")], [saved({ talla: "31" })], defaults);
    expect(rows).toMatchObject([
      { id: "id-31", sku: "OLD-31", name: "31 / Rojo", price: "20.00" },
      { sku: "CAM-31-AZUL", name: "31 / Azul", price: "10.00" },
    ]);
    expect(rows[1].id).toBeUndefined();
    expect(new Set(rows.map((row) => row.key)).size).toBe(2);
  });

  it("keeps the first matching row when an option is removed", () => {
    const current = [saved({ talla: "31", color: "Rojo" }), saved({ talla: "31", color: "Azul" })];
    expect(buildVariants([talla("31")], current, defaults)).toMatchObject([{ id: "id-31-Rojo", name: "31" }]);
  });

  it("does not turn the default variant into a combination", () => {
    const rows = buildVariants([talla("31")], [saved({})], defaults);
    expect(rows[0].id).toBeUndefined();
  });

  it("does not bring back combinations removed by hand", () => {
    const rows = buildVariants([talla("31", "32", "33")], [], { ...defaults, excluded: [{ talla: "32" }] });
    expect(rows.map((row) => row.name)).toEqual(["31", "33"]);
    const extended = buildVariants([talla("31", "32"), color("Rojo")], [], {
      ...defaults,
      excluded: [{ talla: "32" }],
    });
    expect(extended.map((row) => row.name)).toEqual(["31 / Rojo"]);
  });

  it("follows the product SKU only in rows whose SKU was not typed", () => {
    const [auto] = buildVariants([talla("31")], [], { ...defaults, sku: "A" });
    const typed = { ...saved({ talla: "32" }), id: undefined, sku: "MINE" };
    const rows = buildVariants([talla("31", "32")], [auto, typed], { ...defaults, sku: "B" });
    expect(rows.map((row) => row.sku)).toEqual(["B-31", "MINE"]);
  });

  it("does not derive a SKU that another row already has", () => {
    const typed = saved({ talla: "31" }, { sku: "CAM-32" });
    const rows = buildVariants([talla("31", "32")], [typed], defaults);
    expect(rows.map((row) => row.sku)).toEqual(["CAM-32", "CAM-32-2"]);
  });
});
