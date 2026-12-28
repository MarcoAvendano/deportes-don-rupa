import { ArrowLeft, Printer } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  CancelDraftButton,
  FINAL_CONSUMER,
  formatDiscount,
  PAYMENT_LABELS,
  SALE_STATUS_LABELS,
} from "@/modules/sales";
import { getSale } from "@/modules/sales/server";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/page-skeleton";
import { formatDateTime } from "@/shared/lib/dates";
import { formatCents } from "@/shared/lib/money";
import { Button } from "@/shared/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";

export const metadata: Metadata = { title: "Venta" };

async function SaleContent({ params }: { params: PageProps<"/sales/[id]">["params"] }) {
  const { id } = await params;
  const sale = await getSale(id);
  if (!sale) notFound();

  const facts = [
    ["Fecha", formatDateTime(sale.date)],
    ["Cliente", sale.customerName ?? FINAL_CONSUMER],
    ...(sale.customerIdentification ? [["Identificación", sale.customerIdentification]] : []),
    ["Vendedor", sale.sellerName],
    ["Estado", SALE_STATUS_LABELS[sale.status]],
  ];
  const { payment } = sale;
  const amounts = [
    ["Subtotal", formatCents(sale.subtotalCents)],
    ...(sale.discount
      ? [[`Descuento ${formatDiscount(sale.discount)}`, `−${formatCents(sale.discountCents)}`]]
      : []),
    ["Total", formatCents(sale.totalCents)],
    ...(payment ? [["Pago", PAYMENT_LABELS[payment.method]]] : []),
    ...(payment?.receivedCents != null ? [["Recibido", formatCents(payment.receivedCents)]] : []),
    ...(payment?.changeCents != null ? [["Cambio", formatCents(payment.changeCents)]] : []),
    ...(payment?.reference ? [["Referencia", payment.reference]] : []),
  ];
  const title = sale.number ? `Venta #${sale.number}` : sale.status === "draft" ? "Borrador" : "Venta cancelada";

  return (
    <>
      <PageHeader title={title}>
        <Button variant="outline" asChild>
          <Link href="/sales">
            <ArrowLeft /> Ventas
          </Link>
        </Button>
        {sale.status === "confirmed" && (
          <Button asChild>
            <Link href={`/sales/${sale.id}/receipt`} target="_blank">
              <Printer /> Imprimir ticket
            </Link>
          </Button>
        )}
        {sale.status === "draft" && (
          <>
            <CancelDraftButton saleId={sale.id} />
            <Button asChild>
              <Link href={`/pos?draft=${sale.id}`}>Continuar</Link>
            </Button>
          </>
        )}
      </PageHeader>
      <dl className="mb-6 grid grid-cols-2 gap-3 rounded-lg border p-4 text-sm sm:grid-cols-3 lg:grid-cols-5">
        {facts.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium break-words">{value}</dd>
          </div>
        ))}
      </dl>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Producto</TableHead>
            <TableHead className="text-right">Cantidad</TableHead>
            <TableHead className="text-right max-sm:hidden">Precio</TableHead>
            <TableHead className="text-right max-sm:hidden">Descuento</TableHead>
            <TableHead className="text-right">Importe</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {sale.items.map((item) => (
            <TableRow key={item.id}>
              <TableCell className="whitespace-normal sm:min-w-40">
                <span className="font-medium">{item.productName}</span>
                <span className="block text-xs text-muted-foreground">
                  {item.variantName} · {item.sku}
                </span>
                <span className="block text-xs tabular-nums sm:hidden">
                  {formatCents(item.unitPriceCents)} c/u
                  {item.discount && ` · descuento −${formatCents(item.discountCents)}`}
                </span>
              </TableCell>
              <TableCell className="text-right tabular-nums">{item.quantity}</TableCell>
              <TableCell className="text-right tabular-nums max-sm:hidden">
                {formatCents(item.unitPriceCents)}
              </TableCell>
              <TableCell className="text-right tabular-nums max-sm:hidden">
                {item.discount ? `−${formatCents(item.discountCents)}` : "—"}
              </TableCell>
              <TableCell className="text-right font-medium tabular-nums">{formatCents(item.totalCents)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <dl className="mt-4 ml-auto grid w-full max-w-xs grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm tabular-nums">
        {amounts.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className={label === "Total" ? "text-lg font-semibold" : "text-muted-foreground"}>{label}</dt>
            <dd className={`text-right break-all ${label === "Total" ? "text-lg font-semibold" : ""}`}>{value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

export default function SalePage({ params }: PageProps<"/sales/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SaleContent params={params} />
    </Suspense>
  );
}
