import Link from "next/link";
import { FINAL_CONSUMER } from "@/modules/sales";
import { formatDateTime } from "@/shared/lib/dates";
import { formatCents } from "@/shared/lib/money";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { formatPercent, marginPct } from "../metrics";
import type { LatestSale } from "../types";
import { Empty, Panel, Section } from "./section";

/** On a phone the header is hidden, so each amount carries its name. */
const PhoneLabel = ({ children }: { children: string }) => (
  <span className="block text-xs font-normal text-muted-foreground sm:hidden">{children}</span>
);

export function LatestSales({ sales }: { sales: LatestSale[] }) {
  return (
    <Section
      title="Últimas 5 ventas"
      description="Las más recientes, sin importar el periodo elegido."
      action={
        <Button variant="ghost" size="sm" asChild>
          <Link href="/sales">Ver todas</Link>
        </Button>
      }
    >
      {sales.length === 0 ? (
        <Empty>Todavía no hay ventas.</Empty>
      ) : (
        <Panel>
          <Table aria-label="Últimas 5 ventas">
            <TableHeader className="max-sm:hidden">
              <TableRow>
                <TableHead>Número</TableHead>
                <TableHead>Fecha</TableHead>
                <TableHead>Cliente</TableHead>
                <TableHead className="text-right">Cobrado con IVA</TableHead>
                <TableHead className="text-right">Ganancia</TableHead>
                <TableHead className="text-right">Margen</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sales.map((sale) => (
                <TableRow key={sale.id} className="max-sm:grid max-sm:grid-cols-3 max-sm:py-2">
                  <TableCell className="font-medium tabular-nums max-sm:py-1">
                    <Link href={`/sales/${sale.id}`} className="underline underline-offset-4">
                      #{sale.number}
                    </Link>
                  </TableCell>
                  <TableCell className="whitespace-normal max-sm:col-span-2 max-sm:py-1 max-sm:text-right">
                    {formatDateTime(sale.date)}
                  </TableCell>
                  <TableCell className="break-words whitespace-normal max-sm:col-span-3 max-sm:py-1">
                    {sale.customerName ?? FINAL_CONSUMER}
                  </TableCell>
                  <TableCell className="text-right tabular-nums max-sm:py-1 max-sm:text-left">
                    <PhoneLabel>Cobrado con IVA</PhoneLabel>
                    {formatCents(sale.chargedCents)}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums max-sm:py-1 max-sm:text-center">
                    <PhoneLabel>Ganancia</PhoneLabel>
                    {sale.hasCost ? (
                      formatCents(sale.salesCents - sale.costCents)
                    ) : (
                      <Badge variant="outline">Sin costo</Badge>
                    )}
                    {sale.isEstimated && (
                      <Badge variant="secondary" className="ml-1 max-sm:mx-auto max-sm:mt-1 max-sm:flex">
                        Estimado
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums max-sm:py-1">
                    <PhoneLabel>Margen</PhoneLabel>
                    {formatPercent(sale.hasCost ? marginPct(sale.salesCents, sale.costCents) : null)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Panel>
      )}
    </Section>
  );
}
