import { Suspense } from "react";
import { requireUser } from "@/modules/auth/server";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/page-skeleton";

async function PosContent() {
  await requireUser();
  return <PageHeader title="Punto de venta" />;
}

export default function PosPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PosContent />
    </Suspense>
  );
}
