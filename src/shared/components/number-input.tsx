"use client";

import type { ChangeEvent, ComponentProps } from "react";
import { isNumericText, type NumericKind } from "@/shared/lib/numeric-text";
import { Input } from "@/shared/ui/input";

type NumberInputProps = Omit<ComponentProps<typeof Input>, "type" | "inputMode" | "value" | "onChange"> & {
  kind: NumericKind;
  value: string | number;
  onValueChange: (text: string) => void;
};

/**
 * A text field that only takes numbers. A change that is not one is refused as a
 * whole: dropping just the odd characters would turn "1.5" units into 15.
 */
export function NumberInput({ kind, value, onValueChange, ...props }: NumberInputProps) {
  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const text = input.value.trim();
    if (isNumericText(kind, text)) {
      onValueChange(text);
      return;
    }
    // React puts the old text back with the cursor at the end: return it to its place,
    // and before the next key, or fast typing would land out of order.
    const cursor = (input.selectionStart ?? 0) - (input.value.length - String(value).length);
    queueMicrotask(() => {
      if (document.activeElement === input) input.setSelectionRange(cursor, cursor);
    });
  }

  return (
    <Input
      {...props}
      type="text"
      inputMode={kind === "units" ? "numeric" : "decimal"}
      autoComplete="off"
      value={value}
      onChange={handleChange}
    />
  );
}
