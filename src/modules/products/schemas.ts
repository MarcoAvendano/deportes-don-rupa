import { z } from "zod";
import { MAX_CENTS } from "@/shared/lib/money";
import { IMAGE_EXTENSIONS, MAX_IMAGE_BYTES, MAX_IMAGES, type ImageType } from "./images";

export const MAX_VARIANTS = 100;
export const MAX_OPTIONS = 3;
/** The limit of a stock adjustment. */
const MAX_INITIAL_STOCK = 1_000_000;

const text = z.string().trim().normalize("NFC");
const required = (missing: string, max: number, tooLong: string) => text.min(1, missing).max(max, tooLong);

const sku = required("Ingresa el SKU.", 64, "El SKU es demasiado largo.");
const status = z.enum(["active", "inactive", "archived"], "Selecciona un estado.");
const cents = (message: string) => z.number(message).int(message).min(0, message).max(MAX_CENTS, message);
const images = z
  .array(z.string().regex(/^products\/[0-9a-f-]{36}\.(png|jpg|webp)$/, "La imagen no es válida."))
  .max(MAX_IMAGES, `Máximo ${MAX_IMAGES} imágenes.`);
const WHOLE_UNITS = "Ingresa una cantidad entera.";
const optionValue = required("El valor está vacío.", 40, "El valor es demasiado largo.");

const variant = z.object({
  id: z.uuid().optional(),
  sku,
  name: required("Ingresa el nombre.", 200, "El nombre es demasiado largo."),
  price_cents: cents("Ingresa un precio válido."),
  cost_cents: cents("Ingresa un costo válido."),
  /** Only for new variants. */
  initial_stock: z
    .number(WHOLE_UNITS)
    .int(WHOLE_UNITS)
    .min(0, WHOLE_UNITS)
    .max(MAX_INITIAL_STOCK, "Máximo 1.000.000 de unidades.")
    .optional(),
  status,
  option_values: z.array(optionValue).max(MAX_OPTIONS),
  images,
});

/** The payload of `save_product`, which enforces the rules between its parts. */
export const productSchema = z.object({
  id: z.uuid().optional(),
  /** What the editor loaded; the save fails if someone else saved since. */
  version: z.iso.datetime({ offset: true }).optional(),
  name: required("Ingresa el nombre.", 120, "El nombre es demasiado largo."),
  sku,
  description: text.max(2000, "La descripción es demasiado larga."),
  status,
  images,
  options: z
    .array(
      z.object({
        name: required("Ingresa el nombre de la opción.", 40, "El nombre de la opción es demasiado largo."),
        values: z.array(optionValue).min(1, "Agrega al menos un valor.").max(MAX_VARIANTS),
      }),
    )
    .max(MAX_OPTIONS, `Máximo ${MAX_OPTIONS} opciones.`)
    .superRefine((options, context) => {
      const names = options.map((option) => option.name.toLowerCase());
      names.forEach((name, index) => {
        if (names.indexOf(name) !== index) {
          context.addIssue({ code: "custom", path: [index, "name"], message: "Ya hay una opción con ese nombre." });
        }
      });
    }),
  variants: z
    .array(variant)
    .min(1, "Debe quedar al menos una variante.")
    .max(MAX_VARIANTS, `Máximo ${MAX_VARIANTS} variantes.`),
}).refine((product) => !product.id || product.version, "Recarga la página antes de guardar.");

export type ProductPayload = z.input<typeof productSchema>;

export const imageUploadsSchema = z
  .array(
    z.object({
      type: z.enum(Object.keys(IMAGE_EXTENSIONS) as ImageType[], "Usa una imagen PNG, JPG o WEBP."),
      size: z.number().int().positive().max(MAX_IMAGE_BYTES, "La imagen supera los 5 MB."),
    }),
  )
  .min(1)
  // Two for the product and two for each variant.
  .max(MAX_IMAGES * (MAX_VARIANTS + 1));
