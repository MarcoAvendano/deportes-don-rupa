"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { PAGE_SIZE } from "@/shared/lib/search";
import { Button } from "@/shared/ui/button";

/** Previous and next links over `?page=`, keeping the other params. */
export function Pagination({ page, total }: { page: number; total: number }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (pageCount === 1) return null;

  function hrefFor(target: number) {
    const params = new URLSearchParams(searchParams);
    if (target === 1) params.delete("page");
    else params.set("page", String(target));
    const search = params.toString();
    return search ? `${pathname}?${search}` : pathname;
  }

  return (
    <nav aria-label="Paginación" className="mt-4 flex items-center justify-end gap-2">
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
