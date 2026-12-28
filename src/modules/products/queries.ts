import "server-only";
import { z } from "zod";
import { requireAdmin } from "@/modules/auth/server";
import { containsPattern, pageRange } from "@/shared/lib/search";
import { createClient } from "@/shared/supabase/server";
import type { ProductDetail, ProductPage } from "./types";

type ListParams = { q: string; page: number; pageSize: number; status: "current" | "archived" };

export async function listProducts({ q, page, pageSize, status }: ListParams): Promise<ProductPage> {
  await requireAdmin();
  const supabase = await createClient();
  const { from, to } = pageRange(page, pageSize);
  let query = supabase
    .from("products")
    .select("id, name, sku, status, product_variants(price_cents), product_images(path, position)", {
      count: "exact",
    })
    .in("status", status === "archived" ? ["archived"] : ["active", "inactive"])
    .neq("product_variants.status", "archived")
    .is("product_images.variant_id", null)
    .order("position", { referencedTable: "product_images" });
  if (q) query = query.ilike("search_text", containsPattern(q));
  const { data, count, error } = await query.order("name").order("id").range(from, to);

  // A page past the end is an error or an empty result, depending on the offset.
  const pastTheEnd = page > 1 && (error?.code === "PGRST103" || data?.length === 0);
  if (pastTheEnd) return listProducts({ q, page: 1, pageSize, status });
  if (error) throw new Error("Could not list products", { cause: error });

  return {
    products: data.map((row) => {
      const prices = row.product_variants.map((variant) => variant.price_cents);
      return {
        id: row.id,
        name: row.name,
        sku: row.sku,
        status: row.status,
        imagePath: row.product_images[0]?.path ?? null,
        variantCount: prices.length,
        priceRange: prices.length ? { min: Math.min(...prices), max: Math.max(...prices) } : null,
      };
    }),
    total: count ?? data.length,
    page,
  };
}

/** Everything the editor needs, costs included. */
export async function getProduct(id: string): Promise<ProductDetail | null> {
  await requireAdmin();
  if (!z.uuid().safeParse(id).success) return null;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .select(
      `id, name, sku, description, status, updated_at,
       product_options(id, name, position, product_option_values(id, value, position)),
       product_variants(id, sku, name, price_cents, status, position,
         variant_costs(cost_cents), inventory_levels(on_hand), variant_option_values(option_id, option_value_id)),
       product_images(variant_id, path, position)`,
    )
    .eq("id", id)
    .neq("product_variants.status", "archived")
    .order("position", { referencedTable: "product_options" })
    .order("position", { referencedTable: "product_options.product_option_values" })
    .order("position", { referencedTable: "product_variants" })
    .order("position", { referencedTable: "product_images" })
    .maybeSingle();
  if (error) throw new Error("Could not read the product", { cause: error });
  if (!data) return null;

  const imagesOf = (variantId: string | null) =>
    data.product_images.filter((image) => image.variant_id === variantId).map((image) => image.path);
  const values = new Map(
    data.product_options.flatMap((option) => option.product_option_values.map((item) => [item.id, item.value])),
  );

  return {
    id: data.id,
    name: data.name,
    sku: data.sku,
    description: data.description,
    status: data.status,
    version: data.updated_at,
    images: imagesOf(null),
    options: data.product_options.map((option) => ({
      name: option.name,
      values: option.product_option_values.map((item) => item.value),
    })),
    variants: data.product_variants.map((variant) => ({
      id: variant.id,
      sku: variant.sku,
      name: variant.name,
      priceCents: variant.price_cents,
      costCents: variant.variant_costs?.cost_cents ?? 0,
      onHand: variant.inventory_levels?.on_hand ?? 0,
      status: variant.status,
      optionValues: data.product_options.map((option) => {
        const link = variant.variant_option_values.find((item) => item.option_id === option.id);
        return values.get(link?.option_value_id ?? "") ?? "";
      }),
      images: imagesOf(variant.id),
    })),
  };
}
