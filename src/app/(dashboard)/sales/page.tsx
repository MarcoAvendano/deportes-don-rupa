import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/modules/auth/server";
import {
  CancelDraftButton,
  FINAL_CONSUMER,
  saleStatusLabel,
  type SaleSummary,
  type StatusFilter,
} from "@/modules/sales";
import { listSales, statusFilterSchema } from "@/modules/sales/server";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/page-skeleton";
import { Pagination } from "@/shared/components/pagination";
import { SearchInput } from "@/shared/components/search-input";
import { formatDateTime } from "@/shared/lib/dates";
import { formatCents } from "@/shared/lib/money";
import { DEFAULT_PAGE_SIZE, parsePage, parsePageSize, parseQuery } from "@/shared/lib/search";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";

export const metadata: Metadata = { title: "Ventas" };

const FILTERS: { status: StatusFilter; label: string }[] = [
  { status: "all", label: "Todas" },
  { status: "confirmed", label: "Confirmadas" },
  { status: "draft", label: "Borradores" },
  { status: "cancelled", label: "Canceladas" },
  { status: "voided", label: "Anuladas" },
];

/** The text says the status; the style only reinforces it. */
function badgeVariant({ status, returned }: SaleSummary) {
  if (status === "voided") return "destructive";
  if (status === "cancelled") return "outline";
  return status === "draft" || returned !== "none" ? "secondary" : "default";
}

async function SalesContent({ searchParams }: { searchParams: PageProps<"/sales">["searchParams"] }) {
  const user = await requireUser();
  const isAdmin = user.role === "admin";
  const params = await searchParams;
  const q = parseQuery(params.q);
  const pageSize = parsePageSize(params.size);
  const status = statusFilterSchema.safeParse(params.status).data ?? "all";
  const { sales, total, page } = await listSales({ q, status, page: parsePage(params.page), pageSize });

  function filterHref(target: StatusFilter) {
    const search = new URLSearchParams();
    if (q) search.set("q", q);
    if (pageSize !== DEFAULT_PAGE_SIZE) search.set("size", String(pageSize));
    if (target !== "all") search.set("status", target);
    return search.size ? `/sales?${search}` : "/sales";
  }

  return (
    <>
      <PageHeader
        title="Ventas"
        description={isAdmin ? "Ventas y borradores de la tienda." : "Tus ventas y borradores."}
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput label="Buscar ventas" placeholder="Buscar por número o cliente" />
        <nav aria-label="Filtrar por estado" className="flex flex-wrap gap-1">
          {FILTERS.map((filter) => (
            <Button key={filter.status} variant={filter.status === status ? "secondary" : "ghost"} size="sm" asChild>
              <Link href={filterHref(filter.status)} aria-current={filter.status === status ? "true" : undefined}>
                {filter.label}
              </Link>
            </Button>
          ))}
        </nav>
      </div>
      {sales.length === 0 ? (
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          {q
            ? "No hay ventas que coincidan con la búsqueda."
            : status === "all"
              ? "Todavía no hay ventas."
              : "No hay ventas en este estado."}
        </p>
      ) : (
        <Table>
          <TableHeader className="max-sm:hidden">
            <TableRow>
              <TableHead>Número</TableHead>
              <TableHead>Fecha</TableHead>
              <TableHead>Cliente</TableHead>
              {isAdmin && <TableHead>Vendedor</TableHead>}
              <TableHead>Estado</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {/* On a phone each sale is a small card, so nothing is left off screen. */}
            {sales.map((sale) => (
              <TableRow key={sale.id} className="max-sm:grid max-sm:grid-cols-[1fr_auto] max-sm:py-1">
                <TableCell className="font-medium tabular-nums max-sm:py-1">
                  <Link href={`/sales/${sale.id}`} className="underline underline-offset-4">
                    {sale.number ? `#${sale.number}` : "Ver"}
                  </Link>
                </TableCell>
                <TableCell className="whitespace-normal max-sm:order-3 max-sm:py-1 sm:min-w-28">
                  {formatDateTime(sale.date)}
                  {sale.age && <span className="block text-xs text-muted-foreground">{sale.age}</span>}
                </TableCell>
                <TableCell className="break-words whitespace-normal max-sm:order-2 max-sm:py-1 sm:min-w-36">
                  {sale.customerName ?? FINAL_CONSUMER}
                </TableCell>
                {isAdmin && (
                  <TableCell className="max-sm:order-4 max-sm:py-1 max-sm:text-right max-sm:text-muted-foreground">
                    <span className="max-sm:block max-sm:max-w-40 max-sm:truncate">{sale.sellerName}</span>
                  </TableCell>
                )}
                <TableCell className="max-sm:order-2 max-sm:py-1 max-sm:text-right">
                  <Badge variant={badgeVariant(sale)}>{saleStatusLabel(sale.status, sale.returned)}</Badge>
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums max-sm:order-1 max-sm:py-1">
                  {formatCents(sale.totalCents)}
                  {(sale.refundedCents > 0 || sale.returned !== "none") && (
                    <span className="block text-xs font-normal text-muted-foreground">
                      Neto {formatCents(sale.totalCents - sale.refundedCents)}
                    </span>
                  )}
                </TableCell>
                <TableCell className="text-right max-sm:order-5 max-sm:col-span-2 max-sm:py-1 max-sm:empty:hidden">
                  {sale.status === "draft" && (
                    <>
                      <Button variant="ghost" size="sm" asChild>
                        <Link href={`/pos?draft=${sale.id}`}>Continuar</Link>
                      </Button>
                      <CancelDraftButton saleId={sale.id} />
                    </>
                  )}
                  {(sale.status === "confirmed" || sale.status === "voided") && (
                    <Button variant="ghost" size="sm" asChild>
                      <Link href={`/sales/${sale.id}/receipt`} target="_blank">
                        Ticket
                      </Link>
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <Pagination page={page} pageSize={pageSize} total={total} />
    </>
  );
}

export default function SalesPage({ searchParams }: PageProps<"/sales">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SalesContent searchParams={searchParams} />
    </Suspense>
  );
}
