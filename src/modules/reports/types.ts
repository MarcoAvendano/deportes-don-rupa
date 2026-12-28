export type SalesSummary = {
  /** Without VAT, like every amount except the charged ones. */
  salesCents: number;
  costCents: number;
  /** What customers paid, VAT included. */
  chargedCents: number;
  estimatedSalesCents: number;
  uncostedSalesCents: number;
  salesCount: number;
  ticketCents: number;
};

export type Overview = {
  unit: "day" | "month";
  current: SalesSummary;
  previous: SalesSummary;
  series: { date: string; salesCents: number; costCents: number }[];
};

export type LatestSale = {
  id: string;
  number: number;
  date: string;
  customerName: string | null;
  chargedCents: number;
  salesCents: number;
  costCents: number;
  hasCost: boolean;
  isEstimated: boolean;
};

type Totals = { units: number; salesCents: number; costCents: number };
export type ProductRank = Totals & { id: string; name: string; variants: (Totals & { name: string; sku: string })[] };
export type ProductRanking = { best: ProductRank[]; worst: ProductRank[] };

export type Leaks = {
  listCents: number;
  discountCents: number;
  discountedSales: number;
  refundCents: number;
  refundProfitCents: number;
  refundCount: number;
  belowCostCents: number;
  belowCostCount: number;
  /** The biggest losses only. */
  belowCost: (Totals & { saleId: string; number: number; name: string; variantName: string; isEstimated: boolean })[];
};

export const IDLE_DAYS = [30, 60, 90] as const;

export type InventoryCapital = {
  units: number;
  uncostedUnits: number;
  costCents: number;
  /** Of the units that have a cost. */
  retailCents: number;
  idleUnits: number;
  idleCostCents: number;
  /** The ones holding the most capital only. */
  idle: {
    variantId: string;
    name: string;
    variantName: string;
    sku: string;
    units: number;
    costCents: number;
    hasCost: boolean;
    lastSaleAt: string | null;
  }[];
};
