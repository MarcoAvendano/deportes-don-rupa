import { X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { formatQuantity, MOVEMENT_LABELS, type MovementType } from "@/modules/inventory";
import { getStockItem, listMovements, movementTypeSchema } from "@/modules/inventory/server";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/page-skeleton";
import { Pagination } from "@/shared/components/pagination";
import { SearchInput } from "@/shared/components/search-input";
import { formatDateTime } from "@/shared/lib/dates";
import { DEFAULT_PAGE_SIZE, parsePage, parsePageSize, parseQuery } from "@/shared/lib/search";
import { Button } from "@/shared/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";

export const metadata: Metadata = { title: "Movimientos" };

const TYPES = Object.keys(MOVEMENT_LABELS) as MovementType[];
const FILTERS = [null, ...TYPES];

async function MovementsContent({
  searchParams,
}: {
  searchParams: PageProps<"/inventory/movements">["searchParams"];
}) {
  const params = await searchParams;
  const q = parseQuery(params.q);
  const pageSize = parsePageSize(params.size);
  const type = movementTypeSchema.safeParse(params.type).data ?? null;
  const variantId = typeof params.variant === "string" ? params.variant : null;
  const [{ movements, total, page }, variant] = await Promise.all([
    listMovements({ q, type, variantId, page: parsePage(params.page), pageSize }),
    variantId ? getStockItem(variantId) : null,
  ]);

  function hrefFor(targetType: MovementType | null, targetVariant: string | null) {
    const search = new URLSearchParams();
    if (q) search.set("q", q);
    if (pageSize !== DEFAULT_PAGE_SIZE) search.set("size", String(pageSize));
    if (targetType) search.set("type", targetType);
    if (targetVariant) search.set("variant", targetVariant);
    return search.size ? `/inventory/movements?${search}` : "/inventory/movements";
  }

  return (
    <>
      <PageHeader title="Movimientos" description="Historial de cambios en las existencias." />
      {variantId && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm">
          <p>
            {variant ? (
              <>
                Solo <strong>{variant.productName}</strong> · {variant.variantName} · {variant.sku}
              </>
            ) : (
              "La variante no existe."
            )}
          </p>
          <Button variant="outline" size="sm" asChild>
            <Link href={hrefFor(type, null)}>
              <X /> Ver todas las variantes
            </Link>
          </Button>
        </div>
      )}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput label="Buscar movimientos" placeholder="Buscar por producto, variante o SKU" />
        <nav aria-label="Filtrar por tipo" className="flex flex-wrap gap-1">
          {FILTERS.map((filter) => (
            <Button key={filter ?? "all"} variant={filter === type ? "secondary" : "ghost"} size="sm" asChild>
              <Link href={hrefFor(filter, variantId)} aria-current={filter === type ? "true" : undefined}>
                {filter ? MOVEMENT_LABELS[filter] : "Todos"}
              </Link>
            </Button>
          ))}
        </nav>
      </div>
      {movements.length === 0 ? (
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          {q || type ? "No hay movimientos que coincidan con los filtros." : "Todavía no hay movimientos."}
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Fecha</TableHead>
              <TableHead>Producto</TableHead>
              <TableHead>Variante y SKU</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead className="text-right">Cantidad</TableHead>
              <TableHead className="text-right">Existencias</TableHead>
              <TableHead>Motivo</TableHead>
              <TableHead>Usuario</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {movements.map((movement) => (
              <TableRow key={movement.id}>
                <TableCell className="min-w-28 whitespace-normal">{formatDateTime(movement.createdAt)}</TableCell>
                <TableCell className="min-w-40 font-medium whitespace-normal">{movement.productName}</TableCell>
                <TableCell className="min-w-32 whitespace-normal">
                  {movement.variantName}
                  <span className="block text-xs break-all text-muted-foreground">{movement.sku}</span>
                </TableCell>
                <TableCell>{MOVEMENT_LABELS[movement.type]}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {formatQuantity(movement.quantity)}
                </TableCell>
                <TableCell className="text-right tabular-nums">{movement.onHandAfter}</TableCell>
                <TableCell className="min-w-36 break-words whitespace-normal">
                  {movement.sale && (
                    <Link href={`/sales/${movement.sale.id}`} className="block underline underline-offset-4">
                      Venta #{movement.sale.number}
                    </Link>
                  )}
                  {movement.reason ?? (movement.sale ? null : "—")}
                </TableCell>
                <TableCell>{movement.authorName}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <Pagination page={page} pageSize={pageSize} total={total} />
    </>
  );
}

export default function MovementsPage({ searchParams }: PageProps<"/inventory/movements">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MovementsContent searchParams={searchParams} />
    </Suspense>
  );
}
