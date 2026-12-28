"use client";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import type { Discount } from "../totals";

export type DiscountDraft = { type: Discount["type"]; text: string };

const TYPES = [
  { type: "amount", symbol: "$", label: "En dólares" },
  { type: "percent", symbol: "%", label: "En porcentaje" },
] as const;

type DiscountInputProps = {
  /** Names the input, for example "Descuento de la venta". */
  label: string;
  value: DiscountDraft;
  onChange: (value: DiscountDraft) => void;
  invalid: boolean;
  /** The visible text, when "Descuento" alone does not say which. */
  caption?: string;
};

export function DiscountInput({ label, value, onChange, invalid, caption = "Descuento" }: DiscountInputProps) {
  return (
    <div className="flex items-center gap-1">
      <span aria-hidden className="mr-1 text-xs text-muted-foreground">
        {caption}
      </span>
      <div role="group" aria-label={`Tipo de ${label.charAt(0).toLowerCase()}${label.slice(1)}`} className="flex">
        {TYPES.map((option) => (
          <Button
            key={option.type}
            type="button"
            size="icon-sm"
            variant={value.type === option.type ? "secondary" : "ghost"}
            aria-label={option.label}
            aria-pressed={value.type === option.type}
            onClick={() => onChange({ ...value, type: option.type })}
          >
            {option.symbol}
          </Button>
        ))}
      </div>
      <Input
        aria-label={label}
        aria-invalid={invalid}
        value={value.text}
        onChange={(event) => onChange({ ...value, text: event.target.value })}
        inputMode="decimal"
        maxLength={12}
        placeholder="0"
        autoComplete="off"
        className="h-7 w-20 text-right tabular-nums"
      />
    </div>
  );
}
