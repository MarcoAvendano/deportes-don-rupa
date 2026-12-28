import Link from "next/link";
import type { ReactNode } from "react";
import { formatCents } from "@/shared/lib/money";
import { Badge } from "@/shared/ui/badge";
import { Card, CardContent, CardHeader } from "@/shared/ui/card";
import { formatPercent } from "../metrics";
import type { Leaks } from "../types";
import { Figure, Section } from "./section";

function Leak({ title, className, children }: { title: string; className?: string; children: ReactNode }) {
  return (
    <Card size="sm" role="group" aria-label={title} className={className}>
      <CardHeader>
        <h3 className="text-sm font-medium">{title}</h3>
      </CardHeader>
      <CardContent className="grid gap-3">{children}</CardContent>
    </Card>
  );
}

const Nothing = ({ children }: { children: string }) => <p className="text-sm text-muted-foreground">{children}</p>;

export function LeaksSection({ leaks }: { leaks: Leaks }) {
  return (
    <Section title="Fugas de margen" description="Del periodo, sin IVA.">
      <div className="grid gap-3 md:grid-cols-2">
        <Leak title="Descuentos">
          {leaks.discountCents === 0 ? (
            <Nothing>No hubo descuentos.</Nothing>
          ) : (
            <dl className="grid grid-cols-3 gap-2">
              <Figure label="Descontado">{formatCents(leaks.discountCents)}</Figure>
              <Figure label="Del precio de lista">
                {formatPercent(leaks.listCents > 0 ? (leaks.discountCents / leaks.listCents) * 100 : null)}
              </Figure>
              <Figure label="Ventas con descuento">{leaks.discountedSales}</Figure>
            </dl>
          )}
        </Leak>
        <Leak title="Devoluciones y anulaciones">
          {leaks.refundCount === 0 ? (
            <Nothing>No hubo devoluciones ni anulaciones.</Nothing>
          ) : (
            <>
              <dl className="grid grid-cols-3 gap-2">
                <Figure label="Reembolsado">{formatCents(leaks.refundCents)}</Figure>
                <Figure label="Devoluciones">{leaks.refundCount}</Figure>
                <Figure label="Ganancia devuelta">{formatCents(leaks.refundProfitCents)}</Figure>
              </dl>
              <p className="text-xs text-muted-foreground">
                Lo devuelto de productos sin costo cuenta todo como ganancia.
              </p>
            </>
          )}
        </Leak>
        <Leak title="Ventas bajo el costo" className="md:col-span-2">
          {leaks.belowCostCount === 0 ? (
            <Nothing>No se vendió nada bajo el costo.</Nothing>
          ) : (
            <>
              <dl className="grid grid-cols-2 gap-2 sm:max-w-sm">
                <Figure label="Pérdida total">{formatCents(leaks.belowCostCents)}</Figure>
                <Figure label="Líneas de venta">{leaks.belowCostCount}</Figure>
              </dl>
              {leaks.belowCostCount > leaks.belowCost.length && (
                <p className="text-xs text-muted-foreground">
                  Se muestran las {leaks.belowCost.length} mayores pérdidas.
                </p>
              )}
              <ul className="divide-y border-t">
                {leaks.belowCost.map((line, index) => (
                  <li
                    key={`${line.saleId}:${index}`}
                    className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-sm"
                  >
                    <span className="min-w-0 break-words">
                      <Link href={`/sales/${line.saleId}`} className="font-medium underline underline-offset-4">
                        #{line.number}
                      </Link>{" "}
                      {line.name}
                      {line.variantName !== "Única" && ` · ${line.variantName}`} × {line.units}
                      {line.isEstimated && (
                        <Badge variant="secondary" className="ml-2">
                          Estimado
                        </Badge>
                      )}
                    </span>
                    <span className="text-muted-foreground tabular-nums">
                      Vendido {formatCents(line.salesCents)} · Costo {formatCents(line.costCents)} ·{" "}
                      <span className="font-medium text-destructive">
                        Pérdida {formatCents(line.costCents - line.salesCents)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Leak>
      </div>
    </Section>
  );
}
