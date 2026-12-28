import { ParamSelect } from "@/shared/components/param-select";
import { formatDate } from "@/shared/lib/dates";
import { formatCents } from "@/shared/lib/money";
import { formatPercent, marginPct } from "../metrics";
import { IDLE_DAYS, type InventoryCapital } from "../types";
import { Empty, Figure, Panel, Section } from "./section";

const OPTIONS = IDLE_DAYS.map((days) => ({ value: String(days), label: `${days} días` }));

export function InventoryCapitalSection({ inventory, idleDays }: { inventory: InventoryCapital; idleDays: number }) {
  return (
    <Section title="Capital en inventario" description="El stock de hoy, sin importar el periodo elegido. Sin IVA.">
      {inventory.units === 0 ? (
        <Empty>No hay productos en stock.</Empty>
      ) : (
        <div className="grid gap-3">
          <Panel>
            <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Figure label="Stock al costo">{formatCents(inventory.costCents)}</Figure>
              <Figure label="Unidades">{inventory.units}</Figure>
              <Figure label="Ganancia potencial">{formatCents(inventory.retailCents - inventory.costCents)}</Figure>
              <Figure label="Margen potencial">
                {formatPercent(marginPct(inventory.retailCents, inventory.costCents))}
              </Figure>
            </dl>
            {inventory.uncostedUnits > 0 && (
              <p role="note" className="mt-3 text-sm text-muted-foreground">
                {inventory.uncostedUnits === 1 ? "1 unidad no tiene" : `${inventory.uncostedUnits} unidades no tienen`}{" "}
                costo: no entran en el costo ni en la ganancia.
              </p>
            )}
          </Panel>
          <Panel>
            <div className="mb-3 flex items-center gap-2">
              <h3 className="text-sm font-medium">Sin ventas en</h3>
              <ParamSelect param="idle" label="Sin ventas en" options={OPTIONS} defaultValue={String(IDLE_DAYS[0])} />
            </div>
            {inventory.idleUnits === 0 ? (
              <p className="text-sm text-muted-foreground">
                Todo el stock tuvo ventas o ingresó en los últimos {idleDays} días.
              </p>
            ) : (
              <>
                <dl className="grid grid-cols-2 gap-3 sm:max-w-sm">
                  <Figure label="Capital detenido">{formatCents(inventory.idleCostCents)}</Figure>
                  <Figure label="Unidades detenidas">{inventory.idleUnits}</Figure>
                </dl>
                <ul aria-label="Productos sin ventas" className="mt-3 divide-y border-t">
                  {inventory.idle.map((item) => (
                    <li
                      key={item.variantId}
                      className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-sm"
                    >
                      <span className="min-w-0 break-words">
                        {item.name}
                        {item.variantName !== "Única" && ` · ${item.variantName}`}{" "}
                        <span className="text-xs text-muted-foreground">{item.sku}</span>
                      </span>
                      <span className="text-muted-foreground tabular-nums">
                        {item.units} u. ·{" "}
                        <span className="font-medium text-foreground">
                          {item.hasCost ? formatCents(item.costCents) : "Sin costo"}
                        </span>{" "}
                        · {item.lastSaleAt ? `Última venta: ${formatDate(item.lastSaleAt)}` : "Nunca vendido"}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Panel>
        </div>
      )}
    </Section>
  );
}
