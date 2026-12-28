import { formatMonth, formatShortDay } from "@/shared/lib/dates";
import { formatCents } from "@/shared/lib/money";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { formatPercent, marginPct } from "../metrics";
import type { Overview } from "../types";
import { Empty, Panel, Section } from "./section";
import { TrendChart } from "./trend-chart";

export function Trend({ overview }: { overview: Overview }) {
  const byMonth = overview.unit === "month";
  const points = overview.series.map((point) => ({
    label: byMonth ? formatMonth(point.date) : formatShortDay(point.date),
    sales: point.salesCents,
    cost: point.costCents,
    profit: point.salesCents - point.costCents,
    margin: marginPct(point.salesCents, point.costCents),
  }));
  const empty = points.every((point) => point.sales === 0 && point.cost === 0);

  return (
    <Section title="Evolución" description={byMonth ? "Por mes." : "Por día."}>
      {empty ? (
        <Empty>No hay ventas en este periodo.</Empty>
      ) : (
        <Panel>
          <TrendChart points={points} />
          <details className="mt-3">
            <summary className="w-fit cursor-pointer text-sm underline underline-offset-4">Ver datos en tabla</summary>
            <Table aria-label="Datos de la evolución" className="mt-2 text-xs tabular-nums sm:text-sm">
              <TableHeader>
                <TableRow>
                  <TableHead>{byMonth ? "Mes" : "Día"}</TableHead>
                  <TableHead className="text-right">Ventas</TableHead>
                  <TableHead className="text-right">Costo</TableHead>
                  <TableHead className="text-right">Ganancia</TableHead>
                  <TableHead className="text-right">Margen</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {points.map((point) => (
                  <TableRow key={point.label}>
                    <TableCell>{point.label}</TableCell>
                    <TableCell className="text-right">{formatCents(point.sales)}</TableCell>
                    <TableCell className="text-right">{formatCents(point.cost)}</TableCell>
                    <TableCell className="text-right">{formatCents(point.profit)}</TableCell>
                    <TableCell className="text-right">{formatPercent(point.margin)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </details>
        </Panel>
      )}
    </Section>
  );
}
