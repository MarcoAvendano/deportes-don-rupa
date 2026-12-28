import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/modules/auth/server";
import { Pos } from "@/modules/sales";
import { getDraft } from "@/modules/sales/server";
import { PageSkeleton } from "@/shared/components/page-skeleton";

export const metadata: Metadata = { title: "Punto de venta" };

async function PosContent({ searchParams }: { searchParams: PageProps<"/pos">["searchParams"] }) {
  await requireUser();
  const { draft } = await searchParams;
  const draftId = typeof draft === "string" ? draft : null;
  return <Pos key={draftId ?? "new"} draftId={draftId} draft={draftId ? await getDraft(draftId) : null} />;
}

export default function PosPage({ searchParams }: PageProps<"/pos">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PosContent searchParams={searchParams} />
    </Suspense>
  );
}
