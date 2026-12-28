"use client";

import { ActionForm, SubmitButton, TextField } from "@/shared/components/action-form";
import { login } from "../actions";

export function LoginForm() {
  return (
    <ActionForm action={login} className="grid gap-5">
      <TextField name="email" label="Correo" type="email" autoComplete="username" required autoFocus />
      <TextField name="password" label="Contraseña" type="password" autoComplete="current-password" required />
      <SubmitButton size="lg">Ingresar</SubmitButton>
    </ActionForm>
  );
}
