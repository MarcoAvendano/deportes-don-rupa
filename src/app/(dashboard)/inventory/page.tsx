import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AdjustStockDialog } from "@/modules/inventory";
import { listStock } from "@/modules/inventory/server";
import { ProductImage } from "@/modules/products";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/page-skeleton";
import { Pagination } from "@/shared/components/pagination";
import { SearchInput } from "@/shared/components/search-input";
import { DEFAULT_PAGE_SIZE, parsePage, parsePageSize, parseQuery } from "@/shared/lib/search";
import { Button } from "@/shared/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";

export const metadata: Metadata = { title: "Inventario" };

const FILTERS = [
  { stock: "all", label: "Todos" },
  { stock: "out", label: "Sin existencias" },
] as const;

async function InventoryContent({ searchParams }: { searchParams: PageProps<"/inventory">["searchParams"] }) {
  const params = await searchParams;
  const q = parseQuery(params.q);
  const pageSize = parsePageSize(params.size);
  const stock = params.stock === "out" ? "out" : "all";
  const { items, total, page } = await listStock({ q, stock, page: parsePage(params.page), pageSize });

  function filterHref(target: (typeof FILTERS)[number]["stock"]) {
    const search = new URLSearchParams();
    if (q) search.set("q", q);
    if (pageSize !== DEFAULT_PAGE_SIZE) search.set("size", String(pageSize));
    if (target === "out") search.set("stock", target);
    return search.size ? `/inventory?${search}` : "/inventory";
  }

  return (
    <>
      <PageHeader title="Inventario" description="Existencias por variante." />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput label="Buscar en el inventario" placeholder="Buscar por producto, variante o SKU" />
        <nav aria-label="Filtrar por existencias" className="flex gap-1">
          {FILTERS.map((filter) => (
            <Button key={filter.stock} variant={filter.stock === stock ? "secondary" : "ghost"} size="sm" asChild>
              <Link href={filterHref(filter.stock)} aria-current={filter.stock === stock ? "true" : undefined}>
                {filter.label}
              </Link>
            </Button>
          ))}
        </nav>
      </div>
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          {q
            ? "No hay variantes que coincidan con la búsqueda."
            : stock === "out"
              ? "No hay variantes sin existencias."
              : "Todavía no hay productos."}
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-16">
                <span className="sr-only">Imagen</span>
              </TableHead>
              <TableHead>Producto</TableHead>
              <TableHead>Variante</TableHead>
              <TableHead>SKU</TableHead>
              <TableHead className="text-right">Existencias</TableHead>
              <TableHead className="text-right">Reservado</TableHead>
              <TableHead className="text-right">Disponible</TableHead>
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <TableRow key={item.variantId}>
                <TableCell>
                  <ProductImage path={item.imagePath} alt={`${item.productName} ${item.variantName}`} />
                </TableCell>
                <TableCell className="min-w-40 font-medium whitespace-normal">{item.productName}</TableCell>
                <TableCell>{item.variantName}</TableCell>
                <TableCell>{item.sku}</TableCell>
                <TableCell className="text-right tabular-nums">{item.onHand}</TableCell>
                <TableCell className="text-right tabular-nums">{item.reserved}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">{item.available}</TableCell>
                <TableCell className="text-right">
                  <AdjustStockDialog
                    item={item}
                    trigger={
                      <Button variant="ghost" size="sm">
                        Ajustar
                      </Button>
                    }
                  />
                  <Button variant="ghost" size="sm" asChild>
                    <Link href={`/inventory/movements?variant=${item.variantId}`}>Historial</Link>
                  </Button>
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

export default function InventoryPage({ searchParams }: PageProps<"/inventory">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <InventoryContent searchParams={searchParams} />
    </Suspense>
  );
}
