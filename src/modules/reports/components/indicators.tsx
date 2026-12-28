import { ArrowDown, ArrowUp, Minus, TriangleAlert } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { formatCents } from "@/shared/lib/money";
import { Card, CardContent } from "@/shared/ui/card";
import { formatPercent, marginPct, percentChange, pointChange, roundPct } from "../metrics";
import type { Overview } from "../types";

type ChangeProps = {
  value: number | null;
  unit: "%" | "pts";
  /** A cost going up is not good news, nor bad when sales go up too. */
  neutral?: boolean;
  versus: string;
  /** Whether anything was sold or returned in the previous period. */
  hasPrevious: boolean;
};

function Change({ value, unit, neutral, versus, hasPrevious }: ChangeProps) {
  if (value === null) {
    return <p className="text-xs text-muted-foreground">{hasPrevious ? "No se puede comparar" : "Sin datos previos"}</p>;
  }
  const rounded = roundPct(value);
  const Icon = rounded > 0 ? ArrowUp : rounded < 0 ? ArrowDown : Minus;
  const tone =
    neutral || rounded === 0
      ? "text-foreground"
      : rounded > 0
        ? "text-emerald-700 dark:text-emerald-400"
        : "text-destructive";

  return (
    <p className="text-xs text-muted-foreground">
      <span className={`inline-flex items-center gap-0.5 font-medium whitespace-nowrap tabular-nums ${tone}`}>
        <Icon aria-hidden className="size-3" />
        {rounded > 0 && "+"}
        {rounded.toFixed(1)}
        {unit === "%" ? "%" : " pts"}
      </span>{" "}
      {versus}
    </p>
  );
}

function Indicator({ label, value, hint, children }: { label: string; value: string; hint?: string; children: ReactNode }) {
  return (
    <Card size="sm" role="group" aria-label={label} className="gap-1 max-xl:last:col-span-2">
      <CardContent className="grid gap-1">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <p className="text-xl font-semibold tracking-tight break-words tabular-nums sm:text-2xl">{value}</p>
        {hint && <p className="text-xs text-muted-foreground tabular-nums">{hint}</p>}
        {children}
      </CardContent>
    </Card>
  );
}

function Alert({ children }: { children: ReactNode }) {
  return (
    <p role="note" className="flex gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400" />
      <span>{children}</span>
    </p>
  );
}

export function Indicators({ overview, days }: { overview: Overview; days: number }) {
  const { current, previous } = overview;
  const versus = days === 1 ? "vs. el día anterior" : `vs. los ${days} días anteriores`;
  const compared = { versus, hasPrevious: previous.salesCount > 0 || previous.salesCents !== 0 };
  const profit = current.salesCents - current.costCents;
  const margin = marginPct(current.salesCents, current.costCents);

  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5">
        <Indicator
          label="Ventas netas"
          value={formatCents(current.salesCents)}
          hint={`Cobrado con IVA: ${formatCents(current.chargedCents)}`}
        >
          <Change value={percentChange(current.salesCents, previous.salesCents)} unit="%" {...compared} />
        </Indicator>
        <Indicator label="Costo de lo vendido" value={formatCents(current.costCents)}>
          <Change value={percentChange(current.costCents, previous.costCents)} unit="%" {...compared} neutral />
        </Indicator>
        <Indicator label="Ganancia bruta" value={formatCents(profit)}>
          <Change
            value={percentChange(profit, previous.salesCents - previous.costCents)}
            unit="%"
            {...compared}
          />
        </Indicator>
        <Indicator label="Margen" value={formatPercent(margin)}>
          <Change
            value={pointChange(margin, marginPct(previous.salesCents, previous.costCents))}
            unit="pts"
            {...compared}
          />
        </Indicator>
        <Indicator
          label="Ticket promedio"
          value={formatCents(current.ticketCents)}
          hint={current.salesCount === 1 ? "1 venta" : `${current.salesCount} ventas`}
        >
          <Change value={percentChange(current.ticketCents, previous.ticketCents)} unit="%" {...compared} />
        </Indicator>
      </div>
      {current.uncostedSalesCents > 0 && (
        <Alert>
          {formatCents(current.uncostedSalesCents)} vendidos en productos sin costo: su margen aparece como 100%. Carga
          el costo en{" "}
          <Link href="/products" className="font-medium underline underline-offset-4">
            Productos
          </Link>{" "}
          y se corregirá.
        </Alert>
      )}
      {current.estimatedSalesCents > 0 && (
        <Alert>
          {formatCents(current.estimatedSalesCents)} usan un costo estimado: la venta no guardó el suyo y
          se tomó uno posterior.
        </Alert>
      )}
    </div>
  );
}
