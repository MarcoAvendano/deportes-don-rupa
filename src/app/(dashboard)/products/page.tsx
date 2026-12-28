import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ProductImage, STATUS_LABELS } from "@/modules/products";
import { listProducts } from "@/modules/products/server";
import { PageHeader } from "@/shared/components/page-header";
import { PageSkeleton } from "@/shared/components/page-skeleton";
import { Pagination } from "@/shared/components/pagination";
import { SearchInput } from "@/shared/components/search-input";
import { formatCents } from "@/shared/lib/money";
import { DEFAULT_PAGE_SIZE, parsePage, parsePageSize, parseQuery } from "@/shared/lib/search";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";

export const metadata: Metadata = { title: "Productos" };

const FILTERS = [
  { status: "current", label: "Vigentes" },
  { status: "archived", label: "Archivados" },
] as const;

function priceLabel(range: { min: number; max: number } | null) {
  if (!range) return "—";
  return range.min === range.max ? formatCents(range.min) : `${formatCents(range.min)} – ${formatCents(range.max)}`;
}

async function ProductsContent({ searchParams }: { searchParams: PageProps<"/products">["searchParams"] }) {
  const params = await searchParams;
  const q = parseQuery(params.q);
  const pageSize = parsePageSize(params.size);
  const status = params.status === "archived" ? "archived" : "current";
  const { products, total, page } = await listProducts({ q, status, page: parsePage(params.page), pageSize });

  function filterHref(target: (typeof FILTERS)[number]["status"]) {
    const search = new URLSearchParams();
    if (q) search.set("q", q);
    if (pageSize !== DEFAULT_PAGE_SIZE) search.set("size", String(pageSize));
    if (target === "archived") search.set("status", target);
    return search.size ? `/products?${search}` : "/products";
  }

  return (
    <>
      <PageHeader title="Productos" description="Catálogo de la tienda.">
        <Button asChild>
          <Link href="/products/new">
            <Plus /> Nuevo producto
          </Link>
        </Button>
      </PageHeader>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput label="Buscar productos" placeholder="Buscar por nombre o SKU" />
        <nav aria-label="Filtrar por estado" className="flex gap-1">
          {FILTERS.map((filter) => (
            <Button key={filter.status} variant={filter.status === status ? "secondary" : "ghost"} size="sm" asChild>
              <Link href={filterHref(filter.status)} aria-current={filter.status === status ? "true" : undefined}>
                {filter.label}
              </Link>
            </Button>
          ))}
        </nav>
      </div>
      {products.length === 0 ? (
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          {q
            ? "No hay productos que coincidan con la búsqueda."
            : status === "archived"
              ? "No hay productos archivados."
              : "Todavía no hay productos."}
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-16">
                <span className="sr-only">Imagen</span>
              </TableHead>
              <TableHead>Nombre</TableHead>
              <TableHead>SKU</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead className="text-right">Variantes</TableHead>
              <TableHead className="text-right">Precio</TableHead>
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {products.map((product) => (
              <TableRow key={product.id}>
                <TableCell>
                  <ProductImage path={product.imagePath} alt={product.name} />
                </TableCell>
                <TableCell className="min-w-40 font-medium whitespace-normal">
                  <Link href={`/products/${product.id}`} className="hover:underline">
                    {product.name}
                  </Link>
                </TableCell>
                <TableCell>{product.sku}</TableCell>
                <TableCell>
                  <Badge variant={product.status === "active" ? "default" : "outline"}>
                    {STATUS_LABELS[product.status]}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">{product.variantCount}</TableCell>
                <TableCell className="text-right">{priceLabel(product.priceRange)}</TableCell>
                <TableCell className="text-right">
                  <Button variant="ghost" size="sm" asChild>
                    <Link href={`/products/${product.id}`}>Editar</Link>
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

export default function ProductsPage({ searchParams }: PageProps<"/products">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ProductsContent searchParams={searchParams} />
    </Suspense>
  );
}
