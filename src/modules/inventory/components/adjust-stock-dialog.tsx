"use client";

import { useLayoutEffect, useState, type ReactElement } from "react";
import { ActionForm, SubmitButton, TextField } from "@/shared/components/action-form";
import { uuidv4 } from "@/shared/lib/uuid";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/shared/ui/dialog";
import { Field, FieldLabel, FieldLegend, FieldSet } from "@/shared/ui/field";
import { RadioGroup, RadioGroupItem } from "@/shared/ui/radio-group";
import { adjustStock } from "../actions";
import { MAX_REASON_LENGTH, previewAdjustment } from "../schemas";
import type { AdjustMode, StockItem } from "../types";

const MODES: { value: AdjustMode; label: string; quantityLabel: string }[] = [
  { value: "increase", label: "Entrada", quantityLabel: "Cantidad que entra" },
  { value: "decrease", label: "Salida", quantityLabel: "Cantidad que sale" },
  { value: "count", label: "Conteo", quantityLabel: "Cantidad contada" },
];

type FormProps = { item: StockItem; requestId: string; onSaved: () => void };

function AdjustStockForm({ item, requestId, onSaved }: FormProps) {
  const [mode, setMode] = useState<AdjustMode>("increase");
  const [quantity, setQuantity] = useState("");
  const preview = previewAdjustment(mode, quantity, item);
  const levels = [
    ["Existencias", item.onHand],
    ["Reservado", item.reserved],
    ["Disponible", item.available],
  ] as const;

  return (
    <ActionForm action={adjustStock} successMessage="Stock ajustado" onSuccess={onSaved} className="grid gap-4">
      <input type="hidden" name="variant_id" value={item.variantId} />
      <input type="hidden" name="request_id" value={requestId} />
      <dl className="grid grid-cols-3 gap-2 rounded-lg bg-muted p-3 text-center">
        {levels.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-lg font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <FieldSet>
        <FieldLegend variant="label">Tipo de ajuste</FieldLegend>
        <RadioGroup
          name="mode"
          value={mode}
          onValueChange={(value) => setMode(value as AdjustMode)}
          className="flex flex-wrap gap-4"
        >
          {MODES.map((option) => (
            <Field key={option.value} orientation="horizontal" className="w-auto">
              <RadioGroupItem id={`mode-${option.value}-${item.variantId}`} value={option.value} />
              <FieldLabel htmlFor={`mode-${option.value}-${item.variantId}`}>{option.label}</FieldLabel>
            </Field>
          ))}
        </RadioGroup>
      </FieldSet>
      <TextField
        name="quantity"
        label={MODES.find((option) => option.value === mode)!.quantityLabel}
        value={quantity}
        onChange={(event) => setQuantity(event.target.value)}
        inputMode="numeric"
        maxLength={7}
        required
        autoComplete="off"
      />
      <p role="status" className="text-sm">
        {preview?.problem === "insufficient_stock" ? (
          <span className="text-destructive">No alcanza: unidades disponibles, {item.available}.</span>
        ) : preview ? (
          <>
            Existencias al guardar: <strong className="tabular-nums">{preview.onHand}</strong>
            {preview.problem && <span className="block">Sin cambios respecto a las existencias actuales.</span>}
          </>
        ) : (
          <span className="text-muted-foreground">Ingresa una cantidad entera para ver el resultado.</span>
        )}
      </p>
      <TextField name="reason" label="Motivo" maxLength={MAX_REASON_LENGTH} required autoComplete="off" />
      <SubmitButton>Guardar ajuste</SubmitButton>
    </ActionForm>
  );
}

export function AdjustStockDialog({ item, trigger }: { item: StockItem; trigger: ReactElement }) {
  const [open, setOpen] = useState(false);
  // New on every opening; retries from the same dialog repeat it.
  const [requestId, setRequestId] = useState("");

  function handleOpenChange(next: boolean) {
    if (next) setRequestId(uuidv4());
    setOpen(next);
  }
  // Routes stay mounted when hidden: do not come back to an old dialog.
  useLayoutEffect(() => () => setOpen(false), []);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Ajustar stock</DialogTitle>
          <DialogDescription>
            {item.productName} · {item.variantName} · {item.sku}
          </DialogDescription>
        </DialogHeader>
        <AdjustStockForm item={item} requestId={requestId} onSaved={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
