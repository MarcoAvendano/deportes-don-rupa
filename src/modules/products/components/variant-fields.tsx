"use client";

import { Trash2 } from "lucide-react";
import { useId } from "react";
import { TextField } from "@/shared/components/action-form";
import { Button } from "@/shared/ui/button";
import { Field, FieldLabel } from "@/shared/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { STATUS_LABELS, type CatalogStatus, type VariantRow } from "../types";
import { MAX_SKU_LENGTH } from "../variants";
import { ImagePicker } from "./image-picker";

type StatusSelectProps = {
  value: CatalogStatus;
  statuses: CatalogStatus[];
  onChange: (status: CatalogStatus) => void;
};

export function StatusSelect({ value, statuses, onChange }: StatusSelectProps) {
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>Estado</FieldLabel>
      <Select value={value} onValueChange={(status) => onChange(status as CatalogStatus)}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {statuses.map((status) => (
            <SelectItem key={status} value={status}>
              {STATUS_LABELS[status]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

type VariantDataProps = {
  row: VariantRow;
  /** Current units of a saved variant; null for a new one. */
  onHand: number | null;
  errors: Partial<Record<"sku" | "price_cents" | "cost_cents" | "initial_stock", string>>;
  onChange: (changes: Partial<VariantRow>) => void;
};

export function VariantDataFields({ row, onHand, errors, onChange }: VariantDataProps) {
  const id = useId();
  return (
    <>
      <TextField
        id={`${id}-sku`}
        name="variant_sku"
        label="SKU"
        value={row.sku}
        onChange={(event) => onChange({ sku: event.target.value, autoSku: false })}
        error={errors.sku}
        maxLength={MAX_SKU_LENGTH}
        required
        autoComplete="off"
      />
      <TextField
        id={`${id}-price`}
        name="price"
        label="Precio (IVA incluido)"
        inputMode="decimal"
        placeholder="0.00"
        value={row.price}
        onChange={(event) => onChange({ price: event.target.value })}
        error={errors.price_cents}
        required
        autoComplete="off"
      />
      <TextField
        id={`${id}-cost`}
        name="cost"
        label="Costo"
        inputMode="decimal"
        placeholder="0.00"
        value={row.cost}
        onChange={(event) => onChange({ cost: event.target.value })}
        error={errors.cost_cents}
        required
        autoComplete="off"
      />
      {onHand === null ? (
        <TextField
          id={`${id}-stock`}
          name="initial_stock"
          label="Existencias iniciales"
          hideOptional
          inputMode="numeric"
          placeholder="0"
          value={row.stock}
          onChange={(event) => onChange({ stock: event.target.value })}
          error={errors.initial_stock}
          maxLength={9}
          autoComplete="off"
        />
      ) : (
        <TextField id={`${id}-stock`} name="on_hand" label="Existencias" hideOptional value={onHand} disabled readOnly />
      )}
    </>
  );
}

type VariantFieldsProps = {
  row: VariantRow;
  onHand: number | null;
  errors: Partial<Record<"name" | "sku" | "price_cents" | "cost_cents" | "initial_stock" | "images", string>>;
  onChange: (changes: Partial<VariantRow>) => void;
  onRemove: () => void;
};

export function VariantFields({ row, onHand, errors, onChange, onRemove }: VariantFieldsProps) {
  const id = useId();
  const combination = Object.values(row.values).join(" / ");
  return (
    <div role="group" aria-label={`Variante ${combination}`} className="grid gap-3 rounded-lg border p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate font-medium">{combination}</p>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={`Quitar variante ${combination}`}
          onClick={onRemove}
        >
          <Trash2 /> Quitar
        </Button>
      </div>
      <div className="grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-3 min-[1400px]:grid-cols-[minmax(0,1.2fr)_minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <TextField
          id={`${id}-name`}
          name="variant_name"
          label="Nombre"
          value={row.name}
          onChange={(event) => onChange({ name: event.target.value, autoName: false })}
          error={errors.name}
          maxLength={200}
          required
          autoComplete="off"
        />
        <VariantDataFields row={row} onHand={onHand} errors={errors} onChange={onChange} />
        <StatusSelect value={row.status} statuses={["active", "inactive"]} onChange={(status) => onChange({ status })} />
      </div>
      <ImagePicker
        label={`Imágenes de la variante ${combination}`}
        alt={`Variante ${combination}`}
        images={row.images}
        onChange={(images) => onChange({ images })}
        error={errors.images}
        size={56}
      />
    </div>
  );
}
