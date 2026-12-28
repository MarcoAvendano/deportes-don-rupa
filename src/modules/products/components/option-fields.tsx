"use client";

import { Trash2, X } from "lucide-react";
import { useId, useState, type KeyboardEvent } from "react";
import { TextField } from "@/shared/components/action-form";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";

export type EditorOption = { key: string; name: string; values: string[] };

type OptionFieldsProps = {
  option: EditorOption;
  number: number;
  nameError?: string;
  valuesError?: string;
  onRename: (name: string) => void;
  /** Returns why the values were not accepted, or null. */
  onValues: (values: string[]) => string | null;
  onRemove: () => void;
};

export function OptionFields({ option, number, nameError, valuesError, onRename, onValues, onRemove }: OptionFieldsProps) {
  const id = useId();
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const error = problem ?? valuesError;

  /** Adds the typed values; the ones already there are ignored. */
  function add(typed: string[]) {
    const values = [...option.values];
    for (const item of typed) {
      const value = item.trim();
      if (value && !values.some((other) => other.toLowerCase() === value.toLowerCase())) values.push(value);
    }
    if (values.length > option.values.length) setProblem(onValues(values));
  }

  function handleChange(text: string) {
    const parts = text.split(",");
    const rest = parts.pop()!;
    if (parts.length) add(parts);
    setDraft(rest);
  }

  function commit() {
    add([draft]);
    setDraft("");
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    commit();
  }

  return (
    <div
      role="group"
      aria-label={`Opción ${number}`}
      className="grid items-start gap-3 rounded-lg border p-3 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto]"
    >
      <TextField
        id={`${id}-name`}
        name="option_name"
        label="Nombre de la opción"
        placeholder="Talla"
        value={option.name}
        onChange={(event) => onRename(event.target.value)}
        error={nameError}
        maxLength={40}
        required
        autoComplete="off"
      />
      <Field data-invalid={Boolean(error)}>
        <FieldLabel htmlFor={`${id}-values`}>Valores</FieldLabel>
        <Input
          id={`${id}-values`}
          value={draft}
          onChange={(event) => handleChange(event.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={commit}
          aria-invalid={Boolean(error)}
          aria-describedby={`${id}-help`}
          autoComplete="off"
        />
        {option.values.length > 0 && (
          <ul aria-label={`Valores de la opción ${number}`} className="flex flex-wrap gap-1.5">
            {option.values.map((value) => (
              <li key={value}>
                <Badge variant="secondary" className="h-6 gap-1 pr-1">
                  {value}
                  <button
                    type="button"
                    className="rounded-full p-0.5 hover:bg-foreground/10"
                    aria-label={`Quitar ${value}`}
                    onClick={() => setProblem(onValues(option.values.filter((other) => other !== value)))}
                  >
                    <X className="size-3" />
                  </button>
                </Badge>
              </li>
            ))}
          </ul>
        )}
        <FieldDescription id={`${id}-help`}>Escribe un valor y presiona Enter o coma.</FieldDescription>
        {error && <FieldError>{error}</FieldError>}
      </Field>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="justify-self-end sm:mt-7"
        aria-label={`Eliminar opción ${number}`}
        onClick={onRemove}
      >
        <Trash2 />
      </Button>
    </div>
  );
}
