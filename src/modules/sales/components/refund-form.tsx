"use client";

import { unstable_rethrow } from "next/navigation";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { formatCents } from "@/shared/lib/money";
import { Field, FieldError, FieldLabel, FieldLegend, FieldSet } from "@/shared/ui/field";
import { RadioGroup, RadioGroupItem } from "@/shared/ui/radio-group";
import { Textarea } from "@/shared/ui/textarea";
import type { SaleResult } from "../actions";
import { MAX_REASON_LENGTH } from "../schemas";
import { PAYMENT_LABELS, type PaymentMethod } from "../types";

export type RefundValues = { reason: string; refund_method: PaymentMethod };

type RefundFormProps = {
  submit: (values: RefundValues) => Promise<SaleResult<{ refundCents: number }>>;
  success: string;
  onDone: () => void;
  /** What goes before the reason and the method. */
  children?: ReactNode;
  footer: (state: { pending: boolean; incomplete: boolean }) => ReactNode;
};

/** The reason and method of a refund. Keeps what was typed when it fails. */
export function RefundForm({ submit, success, onDone, children, footer }: RefundFormProps) {
  const [reason, setReason] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSubmit(submission: FormEvent) {
    submission.preventDefault();
    if (pending) return;
    startTransition(async () => {
      try {
        const result = await submit({ reason, refund_method: method });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        toast.success(`${success}: reembolso ${formatCents(result.data.refundCents)}`);
        onDone();
      } catch (thrown) {
        unstable_rethrow(thrown);
        setError("No hubo respuesta del servidor. Reintenta: no se registrará dos veces.");
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="grid min-w-0 gap-4">
      {children}
      <Field>
        <FieldLabel htmlFor="refund-reason">Motivo</FieldLabel>
        <Textarea
          id="refund-reason"
          value={reason}
          onChange={(change) => setReason(change.target.value)}
          maxLength={MAX_REASON_LENGTH}
          required
        />
      </Field>
      <FieldSet>
        <FieldLegend variant="label">Método del reembolso</FieldLegend>
        <RadioGroup value={method} onValueChange={(value) => setMethod(value as PaymentMethod)} className="flex gap-6">
          {(["cash", "transfer"] as const).map((value) => (
            <Field key={value} orientation="horizontal" className="w-auto">
              <RadioGroupItem id={`refund-${value}`} value={value} />
              <FieldLabel htmlFor={`refund-${value}`}>{PAYMENT_LABELS[value]}</FieldLabel>
            </Field>
          ))}
        </RadioGroup>
      </FieldSet>
      {error && <FieldError>{error}</FieldError>}
      {footer({ pending, incomplete: !reason.trim() })}
    </form>
  );
}
