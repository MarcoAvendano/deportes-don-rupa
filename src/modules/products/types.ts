import type { Enums } from "@/shared/supabase/database.types";

export type CatalogStatus = Enums<"catalog_status">;

export const STATUS_LABELS: Record<CatalogStatus, string> = {
  active: "Activo",
  inactive: "Inactivo",
  archived: "Archivado",
};

/** A saved file, or one that is uploaded when the product is saved. */
export type ImageItem = { path: string } | { file: File; url: string };

/** A variant as the editor holds it; money is the text the user typed. */
export type VariantRow<Image = ImageItem> = {
  key: string;
  id?: string;
  sku: string;
  name: string;
  price: string;
  cost: string;
  /** Initial units; only used while the variant is not saved. */
  stock: string;
  status: CatalogStatus;
  images: Image[];
  /** One value per option, by option key. */
  values: Record<string, string>;
  /** The name and SKU follow the values until the user types their own. */
  autoName: boolean;
  autoSku: boolean;
};

export type ProductSummary = {
  id: string;
  name: string;
  sku: string;
  status: CatalogStatus;
  imagePath: string | null;
  variantCount: number;
  /** Null when no variant is left. */
  priceRange: { min: number; max: number } | null;
};

export type ProductPage = {
  products: ProductSummary[];
  total: number;
  /** The page actually shown, which is 1 when the requested one does not exist. */
  page: number;
};

export type ProductDetail = {
  id: string;
  name: string;
  sku: string;
  description: string | null;
  status: CatalogStatus;
  /** Changes on every save. */
  version: string;
  images: string[];
  options: { name: string; values: string[] }[];
  /** Without the archived ones. */
  variants: {
    id: string;
    sku: string;
    name: string;
    priceCents: number;
    costCents: number;
    onHand: number;
    status: CatalogStatus;
    /** One per option, in the same order. */
    optionValues: string[];
    images: string[];
  }[];
};
