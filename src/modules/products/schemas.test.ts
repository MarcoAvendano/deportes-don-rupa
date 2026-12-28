import { describe, expect, it } from "vitest";
import { imageUploadsSchema, productSchema } from "./schemas";

const image = "products/00000000-0000-4000-8000-000000000001.png";
const variant = {
  sku: " A-1 ",
  name: "Única",
  price_cents: 1000,
  cost_cents: 0,
  status: "active" as const,
  option_values: [],
  images: [],
};
const product = {
  name: "  Camiseta ",
  sku: "A-1",
  description: " ",
  status: "active" as const,
  images: [image],
  options: [],
  variants: [variant],
};

const paths = (input: unknown) => productSchema.safeParse(input).error?.issues.map((issue) => issue.path.join("."));

describe("productSchema", () => {
  it("trims text and keeps the payload shape", () => {
    expect(productSchema.parse(product)).toEqual({
      ...product,
      name: "Camiseta",
      description: "",
      variants: [{ ...variant, sku: "A-1" }],
    });
  });

  it("names the field that is missing", () => {
    expect(paths({ ...product, name: " ", sku: "", variants: [{ ...variant, sku: " " }] })).toEqual([
      "name",
      "sku",
      "variants.0.sku",
    ]);
  });

  it("limits money, variants, options and images", () => {
    expect(paths({ ...product, variants: [{ ...variant, price_cents: -1 }] })).toEqual(["variants.0.price_cents"]);
    expect(paths({ ...product, variants: [{ ...variant, cost_cents: 1.5 }] })).toEqual(["variants.0.cost_cents"]);
    expect(paths({ ...product, variants: [] })).toEqual(["variants"]);
    expect(paths({ ...product, variants: Array(101).fill(variant) })).toEqual(["variants"]);
    expect(paths({ ...product, images: [image, image, image] })).toEqual(["images"]);
    expect(paths({ ...product, images: ["../x.svg"] })).toEqual(["images.0"]);
    expect(paths({ ...product, options: Array(4).fill({ name: "x", values: ["a"] }) })).toEqual(["options"]);
  });
});

describe("option names", () => {
  it("cannot repeat, ignoring case", () => {
    const options = [
      { name: "Talla", values: ["a"] },
      { name: "talla ", values: ["b"] },
    ];
    expect(paths({ ...product, options })).toEqual(["options.1.name"]);
  });
});

describe("imageUploadsSchema", () => {
  it("accepts small raster images only", () => {
    expect(imageUploadsSchema.safeParse([{ type: "image/webp", size: 5 * 1024 * 1024 }]).success).toBe(true);
    expect(imageUploadsSchema.safeParse([{ type: "image/svg+xml", size: 10 }]).success).toBe(false);
    expect(imageUploadsSchema.safeParse([{ type: "image/png", size: 5 * 1024 * 1024 + 1 }]).success).toBe(false);
    expect(imageUploadsSchema.safeParse([]).success).toBe(false);
  });
});

describe("initial stock", () => {
  const withStock = (stock: unknown) => ({ ...product, variants: [{ ...variant, initial_stock: stock }] });

  it.each([undefined, 0, 1_000_000])("accepts %j", (stock) => {
    expect(paths(withStock(stock))).toBeUndefined();
  });

  it.each([-1, 1.5, 1_000_001, "3"])("rejects %j", (stock) => {
    expect(paths(withStock(stock))).toEqual(["variants.0.initial_stock"]);
  });
});
