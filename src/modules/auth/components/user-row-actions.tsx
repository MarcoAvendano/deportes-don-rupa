"use client";

import { useState } from "react";
import { ActionForm, SubmitButton, TextField } from "@/shared/components/action-form";
import { SelectField } from "@/shared/components/select-field";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { resetPassword, updateUser } from "../actions";
import type { SystemUser } from "../types";
import { RoleField } from "./role-field";

export function UserRowActions({ user, isCurrentUser }: { user: SystemUser; isCurrentUser: boolean }) {
  const [dialog, setDialog] = useState<"edit" | "password" | null>(null);
  const close = () => setDialog(null);

  return (
    <div className="flex justify-end gap-1">
      <Button variant="ghost" size="sm" onClick={() => setDialog("edit")}>
        Editar
      </Button>
      {!isCurrentUser && (
        <Button variant="ghost" size="sm" onClick={() => setDialog("password")}>
          Restablecer contraseña
        </Button>
      )}
      <Dialog open={dialog !== null} onOpenChange={(open) => !open && close()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{dialog === "password" ? "Restablecer contraseña" : "Editar usuario"}</DialogTitle>
            <DialogDescription>{user.email}</DialogDescription>
          </DialogHeader>
          {dialog === "edit" && (
            <ActionForm action={updateUser} successMessage="Usuario actualizado" onSuccess={close} className="grid gap-4">
              <input type="hidden" name="id" value={user.id} />
              <TextField name="full_name" label="Nombre" defaultValue={user.fullName} required />
              {isCurrentUser ? (
                <>
                  <input type="hidden" name="role" value={user.role} />
                  <input type="hidden" name="is_active" value="true" />
                </>
              ) : (
                <>
                  <RoleField defaultValue={user.role} />
                  <SelectField
                    name="is_active"
                    label="Estado"
                    defaultValue={String(user.isActive)}
                    options={[
                      { value: "true", label: "Activo" },
                      { value: "false", label: "Inactivo" },
                    ]}
                  />
                </>
              )}
              <SubmitButton>Guardar cambios</SubmitButton>
            </ActionForm>
          )}
          {dialog === "password" && (
            <ActionForm action={resetPassword} successMessage="Contraseña restablecida" onSuccess={close} className="grid gap-4">
              <input type="hidden" name="id" value={user.id} />
              <TextField
                name="password"
                label="Contraseña temporal"
                description="Deberá cambiarla al ingresar; hasta entonces no podrá ver datos."
                type="password"
                autoComplete="new-password"
                required
              />
              <SubmitButton>Restablecer</SubmitButton>
            </ActionForm>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
