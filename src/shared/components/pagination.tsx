"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { DEFAULT_PAGE_SIZE, PAGE_SIZES } from "@/shared/lib/search";
import { Button } from "@/shared/ui/button";
import { ParamSelect } from "./param-select";

const SIZE_OPTIONS = PAGE_SIZES.map((size) => ({ value: String(size), label: String(size) }));

/** Page size over `?size=` and links over `?page=`, keeping the other params. */
export function Pagination({ page, pageSize, total }: { page: number; pageSize: number; total: number }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  // Every size would show the same.
  if (total <= PAGE_SIZES[0]) return null;

  function hrefFor(target: number) {
    const params = new URLSearchParams(searchParams);
    if (target === 1) params.delete("page");
    else params.set("page", String(target));
    const search = params.toString();
    return search ? `${pathname}?${search}` : pathname;
  }

  return (
    <nav aria-label="Paginación" className="mt-4 flex flex-wrap items-center justify-end gap-2">
      <div className="mr-auto flex items-center gap-2 text-sm text-muted-foreground">
        <ParamSelect
          param="size"
          label="Elementos por página"
          options={SIZE_OPTIONS}
          defaultValue={String(DEFAULT_PAGE_SIZE)}
        />
        <span className="max-sm:sr-only">por página</span>
      </div>
      <PageLink href={page > 1 ? hrefFor(page - 1) : null}>
        <ChevronLeft /> Anterior
      </PageLink>
      <span className="text-sm text-muted-foreground">
        Página {page} de {pageCount}
      </span>
      <PageLink href={page < pageCount ? hrefFor(page + 1) : null}>
        Siguiente <ChevronRight />
      </PageLink>
    </nav>
  );
}

function PageLink({ href, children }: { href: string | null; children: ReactNode }) {
  if (!href) {
    return (
      <Button variant="outline" size="sm" disabled>
        {children}
      </Button>
    );
  }
  return (
    <Button variant="outline" size="sm" asChild>
      <Link href={href}>{children}</Link>
    </Button>
  );
}
