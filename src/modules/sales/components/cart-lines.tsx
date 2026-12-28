"use client";

import { Minus, Plus, Trash2 } from "lucide-react";
import { ProductImage } from "@/modules/products";
import { formatCents } from "@/shared/lib/money";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import type { CartVariant } from "../types";
import { DiscountInput, type DiscountDraft } from "./discount-input";

export type CartLine = { variant: CartVariant; quantity: number; discount: DiscountDraft };

/** What stops a line from being saved or sold. */
export function lineProblem({ variant, quantity }: CartLine): string | null {
  if (!variant.sellable) return "Ya no está disponible. Quítalo para continuar.";
  if (quantity < 1) return "Ingresa la cantidad.";
  if (quantity > variant.available) {
    if (variant.available <= 0) return "Ya no quedan unidades. Quítalo para continuar.";
    return `Solo hay ${variant.available} ${variant.available === 1 ? "disponible" : "disponibles"}.`;
  }
  return null;
}

type CartLinesProps = {
  lines: (CartLine & { totalCents: number; invalidDiscount: boolean })[];
  onChange: (variantId: string, change: Partial<Pick<CartLine, "quantity" | "discount">>) => void;
  onRemove: (variantId: string) => void;
};

export function CartLines({ lines, onChange, onRemove }: CartLinesProps) {
  if (lines.length === 0) {
    return (
      <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
        El carrito está vacío.
      </p>
    );
  }
  return (
    <ul aria-label="Carrito" className="grid divide-y rounded-lg border">
      {lines.map((line) => {
        const { variant, quantity } = line;
        // Sizes of one product must be told apart by name too.
        const name =
          variant.variantName === "Única" ? variant.productName : `${variant.productName} ${variant.variantName}`;
        const problem = lineProblem(line);
        return (
          <li key={variant.variantId} className="grid gap-2 p-3">
            <div className="flex items-start gap-2">
              <ProductImage path={variant.imagePath} alt={name} size={40} />
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-medium break-words">{variant.productName}</p>
                <p className="text-xs text-muted-foreground">
                  {variant.variantName} · <span className="tabular-nums">{formatCents(variant.priceCents)}</span> c/u
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Quitar ${name} del carrito`}
                onClick={() => onRemove(variant.variantId)}
              >
                <Trash2 />
              </Button>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  aria-label={`Quitar una unidad de ${name}`}
                  disabled={quantity <= 1}
                  onClick={() => onChange(variant.variantId, { quantity: quantity - 1 })}
                >
                  <Minus />
                </Button>
                <Input
                  aria-label={`Cantidad de ${name}`}
                  aria-invalid={Boolean(problem)}
                  value={quantity || ""}
                  onChange={(change) =>
                    onChange(variant.variantId, {
                      quantity: Math.min(Number(change.target.value.replace(/\D/g, "")), 10_000),
                    })
                  }
                  onBlur={() => quantity < 1 && onChange(variant.variantId, { quantity: 1 })}
                  inputMode="numeric"
                  autoComplete="off"
                  className="h-7 w-14 text-center tabular-nums"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  aria-label={`Agregar una unidad de ${name}`}
                  disabled={quantity >= variant.available || !variant.sellable}
                  onClick={() => onChange(variant.variantId, { quantity: quantity + 1 })}
                >
                  <Plus />
                </Button>
              </div>
              <p className="font-semibold tabular-nums">{formatCents(line.totalCents)}</p>
            </div>
            <DiscountInput
              label={`Descuento de ${name}`}
              value={line.discount}
              onChange={(discount) => onChange(variant.variantId, { discount })}
              invalid={line.invalidDiscount}
            />
            {line.invalidDiscount && (
              <p className="text-xs text-destructive">El descuento no puede superar el importe de la línea.</p>
            )}
            {problem && <p className="text-xs text-destructive">{problem}</p>}
          </li>
        );
      })}
    </ul>
  );
}
