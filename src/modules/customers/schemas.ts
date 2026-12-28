import { z } from "zod";

const text = z.string().trim().normalize("NFC");
const required = (missing: string, max: number, tooLong: string) => text.min(1, missing).max(max, tooLong);
/** An empty optional field is stored as null. */
const optional = <T extends z.ZodType<string, string>>(schema: T) =>
  z
    .string()
    .trim()
    .default("")
    .transform((value) => value || null)
    .pipe(schema.nullable());

const fields = {
  full_name: required("Ingresa el nombre.", 120, "El nombre es demasiado largo."),
  identification: required("Ingresa la identificación.", 30, "La identificación es demasiado larga."),
  address: required("Ingresa la dirección.", 250, "La dirección es demasiado larga."),
  phone: optional(text.max(30, "El teléfono es demasiado largo.")),
  email: optional(
    z.string().toLowerCase().max(254, "El correo es demasiado largo.").pipe(z.email("Ingresa un correo válido.")),
  ),
};

export const createCustomerSchema = z.object(fields);

export const updateCustomerSchema = z.object({ id: z.uuid(), ...fields });

export const searchTermSchema = z.string().trim().max(100);
