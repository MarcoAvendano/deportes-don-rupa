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
  ReturnActions,
  saleStatusLabel,
  type SaleDetail,
} from "@/modules/sales";
import { requireUser } from "@/modules/auth/server";
import { getSale } from "@/modules/sales/server";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/page-skeleton";
import { formatDateTime } from "@/shared/lib/dates";
import { formatCents } from "@/shared/lib/money";
import { Button } from "@/shared/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";

export const metadata: Metadata = { title: "Venta" };

function ReturnHistory({ sale }: { sale: SaleDetail }) {
  return (
    <section aria-labelledby="returns-title" className="mt-8">
      <h2 id="returns-title" className="mb-3 text-lg font-semibold">
        Devoluciones
      </h2>
      <ol className="grid gap-3">
        {sale.returns.map((entry) => (
          <li key={entry.id} className="rounded-lg border p-4 text-sm">
            <p className="flex flex-wrap justify-between gap-x-4 font-medium">
              <span>
                {entry.kind === "void" ? "Anulación" : "Devolución"} · {formatDateTime(entry.date)}
              </span>
              <span className="tabular-nums">
                {formatCents(entry.refundCents)} · {PAYMENT_LABELS[entry.method]}
              </span>
            </p>
            <p className="text-muted-foreground">Por {entry.authorName}</p>
            <p className="break-words">Motivo: {entry.reason}</p>
            <ul className="mt-1 text-muted-foreground">
              {sale.items.map((item) => {
                const returned = entry.items.find((other) => other.saleItemId === item.id);
                return (
                  returned && (
                    <li key={item.id} className="break-words">
                      {returned.quantity} × {item.productName} · {item.variantName}
                    </li>
                  )
                );
              })}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  );
}

async function SaleContent({ params }: { params: PageProps<"/sales/[id]">["params"] }) {
  const user = await requireUser();
  const { id } = await params;
  const sale = await getSale(id);
  if (!sale) notFound();

  const facts = [
    ["Fecha", formatDateTime(sale.date)],
    ["Cliente", sale.customerName ?? FINAL_CONSUMER],
    ...(sale.customerIdentification ? [["Identificación", sale.customerIdentification]] : []),
    ["Vendedor", sale.sellerName],
    ["Estado", saleStatusLabel(sale.status, sale.returned)],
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
    ...(sale.returns.length > 0
      ? [
          ["Total reembolsado", `−${formatCents(sale.refundedCents)}`],
          ["Total neto", formatCents(sale.totalCents - sale.refundedCents)],
        ]
      : []),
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
        {user.role === "admin" && sale.number && <ReturnActions sale={sale} />}
        {(sale.status === "confirmed" || sale.status === "voided") && (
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
                {item.returnedQuantity > 0 && (
                  <span className="block text-xs font-medium">
                    Devueltas: {item.returnedQuantity} de {item.quantity}
                  </span>
                )}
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
            <dt className={["Total", "Total neto"].includes(label) ? "text-lg font-semibold" : "text-muted-foreground"}>{label}</dt>
            <dd className={`text-right break-all ${["Total", "Total neto"].includes(label) ? "text-lg font-semibold" : ""}`}>{value}</dd>
          </div>
        ))}
      </dl>
      {sale.returns.length > 0 && <ReturnHistory sale={sale} />}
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
