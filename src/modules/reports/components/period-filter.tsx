import Form from "next/form";
import Link from "next/link";
import { formatDay } from "@/shared/lib/dates";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import type { Period, PeriodKey } from "../period";

const PRESETS: { key: Exclude<PeriodKey, "custom">; label: string }[] = [
  { key: "today", label: "Hoy" },
  { key: "7d", label: "7 días" },
  { key: "30d", label: "30 días" },
  { key: "month", label: "Este mes" },
];

/** The period lives in the URL; `idle` is kept as it is. */
export function PeriodFilter({ period, idle }: { period: Period; idle?: string }) {
  function href(key: PeriodKey) {
    const search = new URLSearchParams();
    if (key !== "30d") search.set("period", key);
    if (idle) search.set("idle", idle);
    return search.size ? `/dashboard?${search}` : "/dashboard";
  }

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <nav aria-label="Periodo" className="flex flex-wrap gap-1">
          {PRESETS.map(({ key, label }) => (
            <Button key={key} variant={key === period.key ? "secondary" : "ghost"} size="sm" asChild>
              <Link href={href(key)} aria-current={key === period.key ? "true" : undefined}>
                {label}
              </Link>
            </Button>
          ))}
        </nav>
        {/* The key refreshes the inputs when another period is chosen. */}
        <Form key={`${period.from}:${period.to}:${period.rejected}`} action="/dashboard" className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="period" value="custom" />
          {idle && <input type="hidden" name="idle" value={idle} />}
          {(
            [
              ["from", "Desde", period.from],
              ["to", "Hasta", period.to],
            ] as const
          ).map(([name, label, value]) => (
            <label key={name} className="grid gap-1 text-xs text-muted-foreground">
              {label}
              <Input type="date" name={name} defaultValue={value} required className="h-7 w-36 text-foreground" />
            </label>
          ))}
          <Button type="submit" size="sm" variant={period.key === "custom" ? "secondary" : "outline"}>
            Aplicar
          </Button>
        </Form>
      </div>
      {period.rejected && (
        <p role="alert" className="text-sm text-destructive">
          El rango elegido no es válido: “Desde” no puede ser posterior a “Hasta” y el máximo es de 3 años. Se muestran
          los últimos 30 días.
        </p>
      )}
      <p className="text-sm font-medium" data-testid="period-range">
        {period.from === period.to ? formatDay(period.from) : `${formatDay(period.from)} – ${formatDay(period.to)}`}
      </p>
    </div>
  );
}
