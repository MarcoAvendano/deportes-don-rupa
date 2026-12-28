import { publicEnv } from "@/shared/supabase/env";

export const PRODUCT_IMAGE_BUCKET = "product-images";
export const PRODUCT_PLACEHOLDER = "/images/shoes-placeholder.svg";
// export const PRODUCT_PLACEHOLDER = "/images/product-placeholder.svg";
export const MAX_IMAGES = 2;
/** Must match the bucket limits in the products migration. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const IMAGE_EXTENSIONS = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" } as const;
export type ImageType = keyof typeof IMAGE_EXTENSIONS;

export function imageProblem(file: { type: string; size: number }): string | null {
  if (!(file.type in IMAGE_EXTENSIONS)) return "Usa una imagen PNG, JPG o WEBP.";
  if (file.size > MAX_IMAGE_BYTES) return "La imagen supera los 5 MB.";
  if (file.size === 0) return "El archivo está vacío.";
  return null;
}

export function productImageUrl(path: string): string {
  return `${publicEnv().url}/storage/v1/object/public/${PRODUCT_IMAGE_BUCKET}/${path}`;
}
