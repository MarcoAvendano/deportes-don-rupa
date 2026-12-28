"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ActionForm, PasswordField, SubmitButton } from "@/shared/components/action-form";
import { changePassword } from "../actions";
import { MIN_PASSWORD_LENGTH } from "../schemas";

export function ChangePasswordForm() {
  const router = useRouter();
  const [changes, setChanges] = useState(0);

  function handleSuccess() {
    // Visited routes stay mounted: do not keep the passwords in the fields.
    setChanges(changes + 1);
    router.replace("/pos");
  }

  return (
    <ActionForm
      key={changes}
      action={changePassword}
      successMessage="Contraseña actualizada"
      onSuccess={handleSuccess}
      className="grid gap-5"
    >
      <PasswordField name="current_password" label="Contraseña actual" autoComplete="current-password" required />
      <PasswordField
        name="password"
        label="Contraseña nueva"
        description={`Al menos ${MIN_PASSWORD_LENGTH} caracteres.`}
        autoComplete="new-password"
        required
      />
      <PasswordField name="password_confirmation" label="Repite la contraseña nueva" autoComplete="new-password" required />
      <SubmitButton size="lg">Cambiar contraseña</SubmitButton>
    </ActionForm>
  );
}
