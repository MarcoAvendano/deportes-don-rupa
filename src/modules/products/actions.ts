"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/modules/auth/server";
import { failure, invalidInput, success, type ActionResult } from "@/shared/lib/action-result";
import { createClient } from "@/shared/supabase/server";
import { saveFailure } from "./failures";
import { IMAGE_EXTENSIONS, PRODUCT_IMAGE_BUCKET, type ImageType } from "./images";
import { imageUploadsSchema, productSchema, type ProductPayload } from "./schemas";

const GENERIC_ERROR = "No se pudo completar la operación. Inténtalo de nuevo.";

export async function saveProduct(payload: ProductPayload): Promise<ActionResult<{ id: string }>> {
  await requireAdmin();
  const parsed = productSchema.safeParse(payload);
  if (!parsed.success) return invalidInput(parsed.error);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_product", { payload: parsed.data });
  if (error) {
    const known = saveFailure(error.message, error.details, parsed.data);
    if (known) return known;
    console.error("saveProduct failed", error.code);
    return failure(GENERIC_ERROR);
  }

  const { id, removed_image_paths: removed } = data as { id: string; removed_image_paths: string[] };
  if (removed.length > 0) {
    // The product is saved: a file left behind is not worth failing for.
    const { error: removeError } = await supabase.storage.from(PRODUCT_IMAGE_BUCKET).remove(removed);
    if (removeError) console.error("saveProduct image cleanup failed", removeError.message, removed);
  }
  revalidatePath("/", "layout");
  return success({ id });
}

/** One signed upload per file, in the same order. The bucket checks the real content limits. */
export async function createImageUploads(
  files: { type: string; size: number }[],
): Promise<ActionResult<{ path: string; token: string }[]>> {
  await requireAdmin();
  const parsed = imageUploadsSchema.safeParse(files);
  if (!parsed.success) return invalidInput(parsed.error);

  const supabase = await createClient();
  const uploads = await Promise.all(
    parsed.data.map(async ({ type }) => {
      const path = `products/${crypto.randomUUID()}.${IMAGE_EXTENSIONS[type as ImageType]}`;
      const { data, error } = await supabase.storage.from(PRODUCT_IMAGE_BUCKET).createSignedUploadUrl(path);
      if (error) console.error("createImageUploads failed", error.message);
      return data && { path, token: data.token };
    }),
  );
  const ready = uploads.filter((upload) => upload !== null);
  return ready.length === uploads.length ? success(ready) : failure("No se pudieron subir las imágenes.");
}
