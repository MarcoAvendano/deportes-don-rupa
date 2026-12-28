// The JSON returned by the report functions, turned into the DTOs of the module.
import { z } from "zod";
import type { InventoryCapital, LatestSale, Leaks, Overview, ProductRanking, SalesSummary } from "./types";

const int = z.number().int();

const summary = z
  .object({
    sales_cents: int,
    cost_cents: int,
    charged_cents: int,
    estimated_sales_cents: int,
    uncosted_sales_cents: int,
    sales_count: int,
    ticket_cents: int,
  })
  .transform(
    (row): SalesSummary => ({
      salesCents: row.sales_cents,
      costCents: row.cost_cents,
      chargedCents: row.charged_cents,
      estimatedSalesCents: row.estimated_sales_cents,
      uncostedSalesCents: row.uncosted_sales_cents,
      salesCount: row.sales_count,
      ticketCents: row.ticket_cents,
    }),
  );

const point = z
  .object({ date: z.iso.date(), sales_cents: int, cost_cents: int })
  .transform((row) => ({ date: row.date, salesCents: row.sales_cents, costCents: row.cost_cents }));

export const overviewSchema: z.ZodType<Overview> = z.object({
  unit: z.enum(["day", "month"]),
  current: summary,
  previous: summary,
  series: z.array(point),
});

export const latestSalesSchema: z.ZodType<LatestSale[]> = z.array(
  z
    .object({
      id: z.string(),
      number: int,
      confirmed_at: z.string(),
      customer_name: z.string().nullable(),
      charged_cents: int,
      sales_cents: int,
      cost_cents: int,
      has_cost: z.boolean(),
      is_estimated: z.boolean(),
    })
    .transform((row) => ({
      id: row.id,
      number: row.number,
      date: row.confirmed_at,
      customerName: row.customer_name,
      chargedCents: row.charged_cents,
      salesCents: row.sales_cents,
      costCents: row.cost_cents,
      hasCost: row.has_cost,
      isEstimated: row.is_estimated,
    })),
);

const totals = { units: int, sales_cents: int, cost_cents: int };
const toTotals = (row: { units: number; sales_cents: number; cost_cents: number }) => ({
  units: row.units,
  salesCents: row.sales_cents,
  costCents: row.cost_cents,
});

const product = z
  .object({
    id: z.string(),
    name: z.string(),
    ...totals,
    variants: z.array(
      z
        .object({ name: z.string(), sku: z.string(), ...totals })
        .transform((row) => ({ name: row.name, sku: row.sku, ...toTotals(row) })),
    ),
  })
  .transform((row) => ({ id: row.id, name: row.name, variants: row.variants, ...toTotals(row) }));

export const productRankingSchema: z.ZodType<ProductRanking> = z.object({
  best: z.array(product),
  worst: z.array(product),
});

export const leaksSchema: z.ZodType<Leaks> = z
  .object({
    list_cents: int,
    discount_cents: int,
    discounted_sales: int,
    refund_cents: int,
    refund_profit_cents: int,
    refund_count: int,
    below_cost_cents: int,
    below_cost_count: int,
    below_cost: z.array(
      z
        .object({
          sale_id: z.string(),
          number: int,
          name: z.string(),
          variant_name: z.string(),
          is_estimated: z.boolean(),
          ...totals,
        })
        .transform((row) => ({
          saleId: row.sale_id,
          number: row.number,
          name: row.name,
          variantName: row.variant_name,
          isEstimated: row.is_estimated,
          ...toTotals(row),
        })),
    ),
  })
  .transform((row) => ({
    listCents: row.list_cents,
    discountCents: row.discount_cents,
    discountedSales: row.discounted_sales,
    refundCents: row.refund_cents,
    refundProfitCents: row.refund_profit_cents,
    refundCount: row.refund_count,
    belowCostCents: row.below_cost_cents,
    belowCostCount: row.below_cost_count,
    belowCost: row.below_cost,
  }));

export const inventoryCapitalSchema: z.ZodType<InventoryCapital> = z
  .object({
    units: int,
    uncosted_units: int,
    cost_cents: int,
    retail_cents: int,
    idle_units: int,
    idle_cost_cents: int,
    idle: z.array(
      z
        .object({
          variant_id: z.string(),
          name: z.string(),
          variant_name: z.string(),
          sku: z.string(),
          units: int,
          cost_cents: int,
          has_cost: z.boolean(),
          last_sale_at: z.string().nullable(),
        })
        .transform((row) => ({
          variantId: row.variant_id,
          name: row.name,
          variantName: row.variant_name,
          sku: row.sku,
          units: row.units,
          costCents: row.cost_cents,
          hasCost: row.has_cost,
          lastSaleAt: row.last_sale_at,
        })),
    ),
  })
  .transform((row) => ({
    units: row.units,
    uncostedUnits: row.uncosted_units,
    costCents: row.cost_cents,
    retailCents: row.retail_cents,
    idleUnits: row.idle_units,
    idleCostCents: row.idle_cost_cents,
    idle: row.idle,
  }));
