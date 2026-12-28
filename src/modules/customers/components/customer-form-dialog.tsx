"use client";

import { useLayoutEffect, useState, type ReactElement } from "react";
import { ActionForm, SubmitButton, TextField } from "@/shared/components/action-form";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/shared/ui/dialog";
import { createCustomer, updateCustomer } from "../actions";
import type { Customer } from "../types";

type CustomerFormDialogProps = {
  /** The button that opens the dialog. */
  trigger: ReactElement;
  /** Edits this customer; without it a new one is created. */
  customer?: Customer;
  onSaved?: (customer: Customer) => void;
};

export function CustomerFormDialog({ trigger, customer, onSaved }: CustomerFormDialogProps) {
  const [open, setOpen] = useState(false);
  // Routes stay mounted when hidden: do not come back to an old dialog.
  useLayoutEffect(() => () => setOpen(false), []);

  function handleSaved(saved: Customer) {
    setOpen(false);
    onSaved?.(saved);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{customer ? "Editar cliente" : "Nuevo cliente"}</DialogTitle>
          <DialogDescription>
            {customer ? customer.fullName : "La identificación no puede repetirse."}
          </DialogDescription>
        </DialogHeader>
        <ActionForm
          key={customer?.id ?? "new"}
          action={customer ? updateCustomer : createCustomer}
          successMessage={customer ? "Cliente actualizado" : "Cliente creado"}
          onSuccess={handleSaved}
          className="grid gap-4"
        >
          {customer && <input type="hidden" name="id" value={customer.id} />}
          <TextField name="full_name" label="Nombre" defaultValue={customer?.fullName} maxLength={120} required autoComplete="off" />
          <TextField
            name="identification"
            label="Identificación"
            defaultValue={customer?.identification}
            maxLength={30}
            required
            autoComplete="off"
          />
          <TextField name="address" label="Dirección" defaultValue={customer?.address} maxLength={250} required autoComplete="off" />
          <TextField name="phone" label="Teléfono" type="tel" defaultValue={customer?.phone ?? ""} maxLength={30} autoComplete="off" />
          <TextField name="email" label="Correo" type="email" defaultValue={customer?.email ?? ""} maxLength={254} autoComplete="off" />
          <SubmitButton>{customer ? "Guardar cambios" : "Crear cliente"}</SubmitButton>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
