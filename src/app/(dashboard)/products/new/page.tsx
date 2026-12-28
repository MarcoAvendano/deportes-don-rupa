import type { Metadata } from "next";
import { Suspense } from "react";
import { requireAdmin } from "@/modules/auth/server";
import { ProductEditor } from "@/modules/products";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/page-skeleton";

export const metadata: Metadata = { title: "Nuevo producto" };

async function NewProductContent() {
  await requireAdmin();
  return (
    <>
      <PageHeader title="Nuevo producto" />
      <ProductEditor />
    </>
  );
}

export default function NewProductPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewProductContent />
    </Suspense>
  );
}
