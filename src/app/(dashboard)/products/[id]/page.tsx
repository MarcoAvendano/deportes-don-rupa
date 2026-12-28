import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ProductEditor } from "@/modules/products";
import { getProduct } from "@/modules/products/server";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/page-skeleton";

export const metadata: Metadata = { title: "Editar producto" };

async function ProductContent({ params }: { params: PageProps<"/products/[id]">["params"] }) {
  const { id } = await params;
  const product = await getProduct(id);
  if (!product) notFound();

  return (
    <>
      <PageHeader title={product.name} description={`SKU ${product.sku}`} />
      {/* Routes stay mounted when hidden: a new version must start a new form. */}
      <ProductEditor key={`${product.id}-${product.version}`} product={product} />
    </>
  );
}

export default function ProductPage({ params }: PageProps<"/products/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ProductContent params={params} />
    </Suspense>
  );
}
