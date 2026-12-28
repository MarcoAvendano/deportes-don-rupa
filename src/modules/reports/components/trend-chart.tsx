"use client";

import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, XAxis, YAxis } from "recharts";
import { formatCents } from "@/shared/lib/money";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/shared/ui/chart";
import { formatPercent } from "../metrics";

export type TrendPoint = { label: string; sales: number; cost: number; profit: number; margin: number | null };

const config = {
  sales: { label: "Ventas netas", color: "var(--chart-2)" },
  cost: { label: "Costo", color: "var(--chart-3)" },
  profit: { label: "Ganancia", color: "var(--chart-1)" },
  margin: { label: "Margen", color: "var(--chart-4)" },
} satisfies ChartConfig;

const compact = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 1,
});

// Both charts take the same room for their axis, so their days line up.
const AXIS_WIDTH = 52;

function tooltipRow(format: (value: number) => string) {
  return function Row(value: unknown, name: unknown) {
    const series = config[name as keyof typeof config];
    return (
      <>
        <span aria-hidden className="size-2.5 shrink-0 rounded-[2px]" style={{ background: series.color }} />
        <span className="text-muted-foreground">{series.label}</span>
        <span className="ml-auto pl-3 font-medium tabular-nums">{format(Number(value))}</span>
      </>
    );
  };
}

export function TrendChart({ points }: { points: TrendPoint[] }) {
  // A line needs two points to be seen.
  const dot = points.length < 2;

  return (
    <div className="grid gap-4">
      <ChartContainer config={config} className="aspect-auto h-64 w-full sm:h-72">
        <ComposedChart
          accessibilityLayer
          data={points}
          margin={{ top: 8, right: 8 }}
          title="Ventas netas, costo y ganancia del periodo"
        >
          <CartesianGrid vertical={false} />
          <XAxis dataKey="label" scale="band" tickLine={false} axisLine={false} minTickGap={12} />
          <YAxis
            width={AXIS_WIDTH}
            tickLine={false}
            axisLine={false}
            tickFormatter={(cents: number) => compact.format(cents / 100)}
          />
          <ReferenceLine y={0} stroke="var(--border)" />
          <ChartTooltip content={<ChartTooltipContent formatter={tooltipRow(formatCents)} />} />
          <ChartLegend content={<ChartLegendContent className="flex-wrap" />} />
          <Bar dataKey="profit" fill="var(--color-profit)" radius={2} maxBarSize={48} isAnimationActive={false} />
          <Line dataKey="sales" stroke="var(--color-sales)" strokeWidth={2} dot={dot} isAnimationActive={false} />
          <Line
            dataKey="cost"
            stroke="var(--color-cost)"
            strokeWidth={2}
            // A dashed dot would look broken.
            strokeDasharray={dot ? undefined : "5 4"}
            dot={dot}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ChartContainer>
      <div>
        <h3 className="mb-1 text-sm font-medium">Margen</h3>
        <ChartContainer config={config} className="aspect-auto h-32 w-full">
          <ComposedChart accessibilityLayer data={points} margin={{ top: 8, right: 8 }} title="Margen del periodo">
            <CartesianGrid vertical={false} />
            <XAxis dataKey="label" scale="band" tickLine={false} axisLine={false} minTickGap={12} />
            <YAxis
              width={AXIS_WIDTH}
              tickLine={false}
              axisLine={false}
              tickCount={3}
              tickFormatter={(value: number) => `${Math.round(value)}%`}
            />
            <ReferenceLine y={0} stroke="var(--border)" />
            <ChartTooltip content={<ChartTooltipContent formatter={tooltipRow(formatPercent)} />} />
            {/* Days without sales have no margin and are left as gaps. */}
            <Line
              dataKey="margin"
              stroke="var(--color-margin)"
              strokeWidth={2}
              dot={{ r: 2.5 }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ChartContainer>
      </div>
    </div>
  );
}
