"use client";

import { Ban, Undo2 } from "lucide-react";
import { useLayoutEffect, useState } from "react";
import { formatCents } from "@/shared/lib/money";
import { uuidv4 } from "@/shared/lib/uuid";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/ui/alert-dialog";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { returnItems, voidSale } from "../actions";
import { refundFor } from "../returns";
import type { SaleDetail } from "../types";
import { RefundForm } from "./refund-form";

type DialogBodyProps = { sale: SaleDetail; returnId: string; onDone: () => void };

const left = (item: SaleDetail["items"][number]) => item.quantity - item.returnedQuantity;

function ReturnBody({ sale, returnId, onDone }: DialogBodyProps) {
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const lines = sale.items
    .filter((item) => left(item) > 0)
    .map((item) => {
      const text = (quantities[item.id] ?? "").trim();
      const units = /^\d*$/.test(text) ? Number(text) : Number.NaN;
      return { item, units, refundCents: refundFor(item, units) };
    });
  const invalid = lines.some((line) => line.refundCents === null);
  const chosen = lines.filter((line) => line.units > 0);
  const totalCents = lines.reduce((sum, line) => sum + (line.refundCents ?? 0), 0);

  return (
    <RefundForm
      success="Devolución registrada"
      onDone={onDone}
      submit={(values) =>
        returnItems({
          ...values,
          id: returnId,
          sale_id: sale.id,
          items: chosen.map(({ item, units }) => ({ sale_item_id: item.id, quantity: units })),
        })
      }
      footer={({ pending, incomplete }) => (
        <Button type="submit" size="lg" disabled={pending || incomplete || invalid || chosen.length === 0}>
          {pending ? "Registrando…" : "Registrar devolución"}
        </Button>
      )}
    >
      <ul aria-label="Productos a devolver" className="grid gap-3">
        {lines.map(({ item, units, refundCents }) => {
          const name = `${item.productName} · ${item.variantName}`;
          return (
            <li key={item.id} className="grid grid-cols-[1fr_auto] items-start gap-x-3 gap-y-1">
              <label htmlFor={`return-${item.id}`} className="min-w-0 break-words">
                <span className="font-medium">{name}</span>
                <span className="block text-xs text-muted-foreground">
                  {item.sku} · quedan {left(item)} de {item.quantity}
                </span>
              </label>
              <Input
                id={`return-${item.id}`}
                aria-label={`Unidades a devolver de ${name}`}
                aria-invalid={refundCents === null}
                aria-describedby={`return-${item.id}-refund`}
                value={quantities[item.id] ?? ""}
                onChange={(change) => setQuantities((current) => ({ ...current, [item.id]: change.target.value }))}
                placeholder="0"
                inputMode="numeric"
                maxLength={5}
                autoComplete="off"
                className="w-20 text-right tabular-nums"
              />
              <p id={`return-${item.id}-refund`} className="col-span-2 text-right text-xs tabular-nums">
                {refundCents === null ? (
                  <span className="text-destructive">
                    {Number.isNaN(units) ? "Ingresa un número entero." : `Máximo ${left(item)}.`}
                  </span>
                ) : (
                  units > 0 && `Reembolso ${formatCents(refundCents)}`
                )}
              </p>
            </li>
          );
        })}
      </ul>
      <p role="status" className="rounded-lg bg-muted p-3 text-center text-lg tabular-nums">
        Reembolso <strong>{formatCents(totalCents)}</strong>
      </p>
    </RefundForm>
  );
}

function VoidBody({ sale, returnId, onDone }: DialogBodyProps) {
  const units = sale.items.reduce((sum, item) => sum + left(item), 0);
  const refundCents = sale.totalCents - sale.refundedCents;

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>¿Anular la venta #{sale.number}?</AlertDialogTitle>
        <AlertDialogDescription>
          {units === 1 ? "Vuelve 1 unidad" : `Vuelven ${units} unidades`} al stock y debes reembolsar{" "}
          <strong className="text-foreground tabular-nums">{formatCents(refundCents)}</strong>. No se puede deshacer.
        </AlertDialogDescription>
      </AlertDialogHeader>
      <RefundForm
        success="Venta anulada"
        onDone={onDone}
        submit={(values) => voidSale({ ...values, id: returnId, sale_id: sale.id })}
        footer={({ pending, incomplete }) => (
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <AlertDialogCancel disabled={pending}>Volver</AlertDialogCancel>
            <Button type="submit" variant="destructive" disabled={pending || incomplete}>
              {pending ? "Anulando…" : "Anular venta"}
            </Button>
          </div>
        )}
      />
    </>
  );
}

const CONTENT = "max-h-[calc(100dvh-2rem)] overflow-y-auto";

/** The administrator's actions on a sale. Stays mounted, so an open dialog survives a refresh. */
export function ReturnActions({ sale }: { sale: SaleDetail }) {
  // The id lives as long as the opened dialog, so a retry cannot apply twice.
  const [dialog, setDialog] = useState<{ kind: "return" | "void"; returnId: string } | null>(null);
  const close = () => setDialog(null);
  // Routes stay mounted when hidden: do not come back to an old dialog.
  useLayoutEffect(() => () => setDialog(null), []);

  const open = (kind: "return" | "void") => setDialog({ kind, returnId: uuidv4() });
  const returnable = sale.items.some((item) => left(item) > 0);

  return (
    <>
      {/* With every unit returned there is nothing left to give back nor to void. */}
      {sale.status === "confirmed" && returnable && (
        <>
          <Button variant="outline" onClick={() => open("return")}>
            <Undo2 /> Devolver productos
          </Button>
          <Button variant="destructive" onClick={() => open("void")}>
            <Ban /> Anular venta
          </Button>
        </>
      )}
      <Dialog open={dialog?.kind === "return"} onOpenChange={(next) => !next && close()}>
        <DialogContent className={CONTENT}>
          <DialogHeader>
            <DialogTitle>Devolver productos</DialogTitle>
            <DialogDescription>Las unidades devueltas vuelven al stock.</DialogDescription>
          </DialogHeader>
          {dialog && <ReturnBody sale={sale} returnId={dialog.returnId} onDone={close} />}
        </DialogContent>
      </Dialog>
      <AlertDialog open={dialog?.kind === "void"} onOpenChange={(next) => !next && close()}>
        <AlertDialogContent className={CONTENT}>
          {dialog && <VoidBody sale={sale} returnId={dialog.returnId} onDone={close} />}
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
