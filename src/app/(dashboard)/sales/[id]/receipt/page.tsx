import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PrintButton, Receipt, ReceiptPaper } from "@/modules/sales";
import { getSale } from "@/modules/sales/server";
import { PageSkeleton } from "@/shared/components/page-skeleton";

export const metadata: Metadata = { title: "Ticket" };

async function ReceiptContent({ params }: { params: PageProps<"/sales/[id]/receipt">["params"] }) {
  const { id } = await params;
  const sale = await getSale(id);
  if (sale?.status !== "confirmed" && sale?.status !== "voided") notFound();
  return (
    <>
      <div className="mb-4 flex justify-center print:hidden">
        <PrintButton />
      </div>
      {/* Only this page prints on the ticket roll; it is opened in its own tab. */}
      <ReceiptPaper>
        <Receipt sale={sale} />
      </ReceiptPaper>
    </>
  );
}

export default function ReceiptPage({ params }: PageProps<"/sales/[id]/receipt">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ReceiptContent params={params} />
    </Suspense>
  );
}
