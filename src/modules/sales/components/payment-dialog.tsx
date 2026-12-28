"use client";

import { useState, type FormEvent } from "react";
import { NumberInput } from "@/shared/components/number-input";
import { centsToInput, formatCents, parseMoneyToCents } from "@/shared/lib/money";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Field, FieldError, FieldLabel, FieldLegend, FieldSet } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import { RadioGroup, RadioGroupItem } from "@/shared/ui/radio-group";
import type { PaymentInput } from "../schemas";
import { PAYMENT_LABELS, type PaymentMethod } from "../types";

type PaymentDialogProps = {
  open: boolean;
  onClose: () => void;
  totalCents: number;
  pending: boolean;
  error: string | null;
  onConfirm: (payment: PaymentInput) => void;
};

function PaymentForm({ totalCents, pending, error, onConfirm }: Omit<PaymentDialogProps, "open" | "onClose">) {
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [received, setReceived] = useState("");
  const [reference, setReference] = useState("");
  const receivedCents = parseMoneyToCents(received);
  const covered = method === "transfer" || (receivedCents !== null && receivedCents >= totalCents);

  function handleSubmit(submission: FormEvent) {
    submission.preventDefault();
    if (!covered || pending) return;
    onConfirm(
      method === "cash"
        ? { method, received_cents: receivedCents!, reference: null }
        : { method, received_cents: null, reference },
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="grid gap-4">
      <FieldSet>
        <FieldLegend variant="label">Método de pago</FieldLegend>
        <RadioGroup value={method} onValueChange={(value) => setMethod(value as PaymentMethod)} className="flex gap-6">
          {(["cash", "transfer"] as const).map((value) => (
            <Field key={value} orientation="horizontal" className="w-auto">
              <RadioGroupItem id={`payment-${value}`} value={value} />
              <FieldLabel htmlFor={`payment-${value}`}>{PAYMENT_LABELS[value]}</FieldLabel>
            </Field>
          ))}
        </RadioGroup>
      </FieldSet>
      {method === "cash" ? (
        <>
          <Field>
            <FieldLabel htmlFor="payment-received">Monto recibido</FieldLabel>
            <div className="flex gap-2">
              <NumberInput
                kind="decimal"
                id="payment-received"
                value={received}
                onValueChange={setReceived}
                maxLength={12}
                autoFocus
                className="h-10 text-right text-lg tabular-nums"
              />
              <Button
                type="button"
                variant="outline"
                className="h-10"
                onClick={() => setReceived(centsToInput(totalCents))}
              >
                Monto exacto
              </Button>
            </div>
          </Field>
          <p role="status" className="rounded-lg bg-muted p-3 text-center text-lg tabular-nums">
            {receivedCents === null ? (
              <span className="text-sm text-muted-foreground">Ingresa el monto para ver el cambio.</span>
            ) : covered ? (
              <>
                Cambio <strong>{formatCents(receivedCents - totalCents)}</strong>
              </>
            ) : (
              <span className="text-destructive">
                Falta <strong>{formatCents(totalCents - receivedCents)}</strong>
              </span>
            )}
          </p>
        </>
      ) : (
        <Field>
          <FieldLabel htmlFor="payment-reference">
            Referencia <span className="font-normal text-muted-foreground">(opcional)</span>
          </FieldLabel>
          <Input
            id="payment-reference"
            value={reference}
            onChange={(change) => setReference(change.target.value)}
            maxLength={100}
            autoComplete="off"
          />
        </Field>
      )}
      {error && <FieldError>{error}</FieldError>}
      <Button type="submit" size="lg" className="h-10" disabled={!covered || pending}>
        {pending ? "Registrando…" : "Confirmar venta"}
      </Button>
    </form>
  );
}

export function PaymentDialog({ open, onClose, ...props }: PaymentDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && !props.pending && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Cobrar</DialogTitle>
          <DialogDescription>
            Total a pagar:{" "}
            <strong className="text-base text-foreground tabular-nums">{formatCents(props.totalCents)}</strong>
          </DialogDescription>
        </DialogHeader>
        <PaymentForm {...props} />
      </DialogContent>
    </Dialog>
  );
}
