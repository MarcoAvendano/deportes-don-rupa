"use client";

import { ActionForm, SubmitButton, TextField } from "@/shared/components/action-form";
import { changePassword } from "../actions";
import { MIN_PASSWORD_LENGTH } from "../schemas";

export function ChangePasswordForm() {
  return (
    <ActionForm action={changePassword} className="grid gap-5">
      <TextField name="current_password" label="Contraseña actual" type="password" autoComplete="current-password" required />
      <TextField
        name="password"
        label="Contraseña nueva"
        description={`Al menos ${MIN_PASSWORD_LENGTH} caracteres.`}
        type="password"
        autoComplete="new-password"
        required
      />
      <TextField name="password_confirmation" label="Repite la contraseña nueva" type="password" autoComplete="new-password" required />
      <SubmitButton size="lg">Cambiar contraseña</SubmitButton>
    </ActionForm>
  );
}
