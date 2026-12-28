"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { toast } from "sonner";
import { ProductImage } from "@/modules/products";
import { formatCents } from "@/shared/lib/money";
import { Input } from "@/shared/ui/input";
import { searchCatalog } from "../actions";
import type { CartVariant } from "../types";

const DEBOUNCE_MS = 250;

type ProductSearchProps = {
  /** The resumed draft, so its own reservation counts as available. */
  saleId: string | null;
  /** Changes when the stock may have, to search again. */
  version: number;
  onAdd: (variant: CartVariant) => void;
};

export function ProductSearch({ saleId, version, onAdd }: ProductSearchProps) {
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<CartVariant[] | null>(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // Effects run again when a hidden route is shown: focus and stock are fresh then.
  useEffect(() => inputRef.current?.focus(), []);

  useEffect(() => {
    const request = ++latest.current;
    const timer = window.setTimeout(
      async () => {
        try {
          const found = await searchCatalog(term, saleId);
          if (request !== latest.current) return;
          setResults(found);
          setFailed(false);
        } catch (error) {
          unstable_rethrow(error);
          if (request === latest.current) setFailed(true);
        }
      },
      term ? DEBOUNCE_MS : 0,
    );
    return () => window.clearTimeout(timer);
  }, [term, saleId, version]);

  /** Enter, which a barcode scanner sends after the SKU. */
  async function handleKeyDown(press: KeyboardEvent<HTMLInputElement>) {
    if (press.key !== "Enter") return;
    press.preventDefault();
    const value = press.currentTarget.value.trim();
    if (!value) return;
    // Cleared at once, so the next scan does not append to this one.
    setTerm("");
    try {
      const found = await searchCatalog(value, saleId);
      const match = found.find((variant) => variant.sku.toLowerCase() === value.toLowerCase());
      if (match) return onAdd(match);
    } catch (error) {
      unstable_rethrow(error);
      toast.error("No se pudo buscar el producto. Inténtalo de nuevo.");
    }
    setTerm((current) => current || value);
  }

  return (
    <div className="grid min-w-0 content-start gap-3">
      <div>
        <label htmlFor="product-search" className="sr-only">
          Buscar producto
        </label>
        <Input
          ref={inputRef}
          id="product-search"
          type="search"
          value={term}
          onChange={(change) => setTerm(change.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Buscar producto o escanear SKU"
          maxLength={100}
          autoComplete="off"
          className="h-10"
        />
      </div>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          No se pudieron cargar los productos. Escribe de nuevo para reintentar.
        </p>
      )}
      {results === null ? (
        !failed && <p className="p-4 text-center text-sm text-muted-foreground">Cargando productos…</p>
      ) : results.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          {term ? "No hay productos que coincidan con la búsqueda." : "Todavía no hay productos para vender."}
        </p>
      ) : (
        <ul
          aria-label="Productos"
          className="grid max-h-[45dvh] grid-cols-1 content-start gap-2 overflow-y-auto p-0.5 sm:grid-cols-2 lg:max-h-none 2xl:grid-cols-3"
        >
          {results.map((variant) => (
            <li key={variant.variantId} className="grid">
              <button
                type="button"
                disabled={variant.available <= 0 || !variant.sellable}
                onClick={() => onAdd(variant)}
                className="flex items-center gap-3 rounded-lg border p-2 text-left outline-none hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
              >
                <ProductImage
                  path={variant.imagePath}
                  alt={`${variant.productName} ${variant.variantName}`}
                  size={56}
                />
                <span className="grid min-w-0 flex-1 text-sm">
                  <span className="font-medium break-words">{variant.productName}</span>
                  <span className="text-xs break-all text-muted-foreground">
                    {variant.variantName} · {variant.sku}
                  </span>
                  <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                    <span className="font-semibold tabular-nums">{formatCents(variant.priceCents)}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {variant.available > 0
                        ? `${variant.available} ${variant.available === 1 ? "disponible" : "disponibles"}`
                        : "Sin existencias"}
                    </span>
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
