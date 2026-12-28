import { z } from "zod";

/** Must match `minimum_password_length` in supabase/config.jsonc. */
export const MIN_PASSWORD_LENGTH = 10;

const email = z.string().trim().toLowerCase().pipe(z.email("Ingresa un correo válido."));
const newPassword = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Usa al menos ${MIN_PASSWORD_LENGTH} caracteres.`)
  // bcrypt ignores anything after 72 bytes.
  .refine((value) => new TextEncoder().encode(value).length <= 72, "La contraseña es demasiado larga.");
const fullName = z.string().trim().min(1, "Ingresa el nombre.").max(120, "El nombre es demasiado largo.");
const role = z.enum(["admin", "seller"], "Selecciona un rol.");

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Ingresa tu contraseña."),
});

export const changePasswordSchema = z
  .object({
    current_password: z.string().min(1, "Ingresa tu contraseña actual."),
    password: newPassword,
    password_confirmation: z.string(),
  })
  .refine((data) => data.password === data.password_confirmation, {
    path: ["password_confirmation"],
    message: "Las contraseñas no coinciden.",
  })
  .refine((data) => data.password !== data.current_password, {
    path: ["password"],
    message: "Elige una contraseña distinta de la actual.",
  });

export const createUserSchema = z.object({ full_name: fullName, email, role, password: newPassword });

export const updateUserSchema = z.object({
  id: z.uuid(),
  full_name: fullName,
  role,
  is_active: z.enum(["true", "false"]).transform((value) => value === "true"),
});

export const resetPasswordSchema = z.object({ id: z.uuid(), password: newPassword });
