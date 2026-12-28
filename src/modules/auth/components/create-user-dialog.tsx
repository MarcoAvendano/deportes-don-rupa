"use client";

import { UserPlus } from "lucide-react";
import { useState } from "react";
import { ActionForm, SubmitButton, TextField } from "@/shared/components/action-form";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/shared/ui/dialog";
import { createUser } from "../actions";
import { MIN_PASSWORD_LENGTH } from "../schemas";
import { RoleField } from "./role-field";

export function CreateUserDialog() {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <UserPlus /> Nuevo usuario
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nuevo usuario</DialogTitle>
          <DialogDescription>Deberá cambiar la contraseña temporal al ingresar por primera vez.</DialogDescription>
        </DialogHeader>
        <ActionForm action={createUser} successMessage="Usuario creado" onSuccess={() => setOpen(false)} className="grid gap-4">
          <TextField name="full_name" label="Nombre" required autoComplete="off" />
          <TextField name="email" label="Correo" type="email" required autoComplete="off" />
          <RoleField />
          <TextField
            name="password"
            label="Contraseña temporal"
            description={`Al menos ${MIN_PASSWORD_LENGTH} caracteres.`}
            type="password"
            autoComplete="new-password"
            required
          />
          <SubmitButton>Crear usuario</SubmitButton>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
