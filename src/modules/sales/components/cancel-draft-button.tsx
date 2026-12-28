"use client";

import { unstable_rethrow } from "next/navigation";
import { useLayoutEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/shared/ui/alert-dialog";
import { Button } from "@/shared/ui/button";
import { cancelDraft } from "../actions";

export function CancelDraftButton({ saleId }: { saleId: string }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  // Routes stay mounted when hidden: do not come back to an old dialog.
  useLayoutEffect(() => () => setOpen(false), []);

  function handleCancel() {
    startTransition(async () => {
      try {
        const result = await cancelDraft(saleId);
        if (result.ok) toast.success("Borrador cancelado");
        else toast.error(result.error);
        setOpen(false);
      } catch (error) {
        unstable_rethrow(error);
        toast.error("No hubo respuesta del servidor. Inténtalo de nuevo.");
      }
    });
  }

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="sm">
          Cancelar borrador
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Cancelar este borrador?</AlertDialogTitle>
          <AlertDialogDescription>
            Las unidades reservadas vuelven a estar disponibles. No se puede deshacer.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Volver</AlertDialogCancel>
          <Button variant="destructive" disabled={pending} onClick={handleCancel}>
            {pending ? "Cancelando…" : "Cancelar borrador"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
