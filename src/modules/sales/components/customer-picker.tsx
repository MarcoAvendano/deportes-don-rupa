"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CustomerFormDialog, searchCustomers } from "@/modules/customers";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { FINAL_CONSUMER, type SaleCustomer } from "../types";

const DEBOUNCE_MS = 250;

type CustomerPickerProps = {
  customer: SaleCustomer | null;
  onChange: (customer: SaleCustomer | null) => void;
};

export function CustomerPicker({ customer, onChange }: CustomerPickerProps) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<SaleCustomer[] | null>(null);
  const latest = useRef(0);
  useLayoutEffect(() => () => setOpen(false), []);

  useEffect(() => {
    const request = ++latest.current;
    if (!open || !term.trim()) return;
    const timer = window.setTimeout(async () => {
      try {
        const found = await searchCustomers(term);
        if (request === latest.current) setResults(found);
      } catch (error) {
        unstable_rethrow(error);
        if (request === latest.current) setResults(null);
      }
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [open, term]);

  function choose(chosen: SaleCustomer | null) {
    onChange(chosen);
    setOpen(false);
    setTerm("");
    setResults(null);
  }

  return (
    <div className="grid gap-2 rounded-lg border p-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">Cliente</p>
          <p className="font-medium break-words">{customer?.fullName ?? FINAL_CONSUMER}</p>
          {customer && <p className="text-xs break-all text-muted-foreground">{customer.identification}</p>}
        </div>
        <Button type="button" variant="outline" size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Cerrar" : "Cambiar cliente"}
        </Button>
      </div>
      {open && (
        <>
          <Input
            type="search"
            aria-label="Buscar cliente"
            placeholder="Nombre o identificación"
            value={term}
            onChange={(change) => setTerm(change.target.value)}
            maxLength={100}
            autoComplete="off"
            autoFocus
          />
          {term.trim() && results && (
            <ul aria-label="Clientes encontrados" className="grid max-h-48 overflow-y-auto">
              {results.map((found) => (
                <li key={found.id} className="grid">
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-auto justify-between gap-2 text-left whitespace-normal"
                    onClick={() => choose(found)}
                  >
                    <span>{found.fullName}</span>
                    <span className="text-xs text-muted-foreground">{found.identification}</span>
                  </Button>
                </li>
              ))}
              {results.length === 0 && <li className="p-2 text-muted-foreground">No hay clientes que coincidan.</li>}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            {customer && (
              <Button type="button" variant="secondary" size="sm" onClick={() => choose(null)}>
                Usar consumidor final
              </Button>
            )}
            <CustomerFormDialog
              trigger={
                <Button type="button" variant="secondary" size="sm">
                  Nuevo cliente
                </Button>
              }
              onSaved={choose}
            />
          </div>
        </>
      )}
    </div>
  );
}
