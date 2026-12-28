import type { Metadata } from "next";
import { Suspense } from "react";
import { requireAdmin } from "@/modules/auth/server";
import {
  daysIn,
  IDLE_DAYS,
  Indicators,
  InventoryCapitalSection,
  LatestSales,
  LeaksSection,
  parsePeriod,
  PeriodFilter,
  ProductRankingSection,
  Trend,
  type Period,
} from "@/modules/reports";
import {
  getInventoryCapital,
  getLatestSales,
  getLeaks,
  getOverview,
  getProductRanking,
} from "@/modules/reports/server";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/page-skeleton";
import { STORE_TIME_ZONE } from "@/shared/lib/dates";

export const metadata: Metadata = { title: "Dashboard" };

async function OverviewContent({ period }: { period: Period }) {
  const overview = await getOverview(period);
  return (
    <>
      <Indicators overview={overview} days={daysIn(period)} />
      <Trend overview={overview} />
    </>
  );
}

async function LatestSalesContent() {
  return <LatestSales sales={await getLatestSales()} />;
}

async function ProductRankingContent({ period }: { period: Period }) {
  return <ProductRankingSection ranking={await getProductRanking(period)} />;
}

async function LeaksContent({ period }: { period: Period }) {
  return <LeaksSection leaks={await getLeaks(period)} />;
}

async function InventoryContent({ idleDays }: { idleDays: number }) {
  return <InventoryCapitalSection inventory={await getInventoryCapital(idleDays)} idleDays={idleDays} />;
}

async function DashboardContent({ searchParams }: { searchParams: PageProps<"/dashboard">["searchParams"] }) {
  await requireAdmin();
  const params = await searchParams;
  const period = parsePeriod(params, new Date(), STORE_TIME_ZONE);
  const idle = IDLE_DAYS.find((days) => String(days) === params.idle);
  // A change of period shows the skeletons again.
  const key = `${period.from}:${period.to}`;

  return (
    <>
      <PageHeader title="Dashboard" description="Montos sin IVA (15%)." />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
        <PeriodFilter period={period} idle={idle && String(idle)} />
        <Suspense key={`overview:${key}`} fallback={<PageSkeleton />}>
          <OverviewContent period={period} />
        </Suspense>
        <Suspense fallback={<PageSkeleton />}>
          <LatestSalesContent />
        </Suspense>
        <Suspense key={`products:${key}`} fallback={<PageSkeleton />}>
          <ProductRankingContent period={period} />
        </Suspense>
        <Suspense key={`leaks:${key}`} fallback={<PageSkeleton />}>
          <LeaksContent period={period} />
        </Suspense>
        <Suspense fallback={<PageSkeleton />}>
          <InventoryContent idleDays={idle ?? IDLE_DAYS[0]} />
        </Suspense>
      </div>
    </>
  );
}

export default function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DashboardContent searchParams={searchParams} />
    </Suspense>
  );
}
