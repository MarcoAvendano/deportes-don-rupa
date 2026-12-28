import { Skeleton } from "@/shared/ui/skeleton";

export function PageSkeleton() {
  return (
    <div className="grid gap-4" role="status" aria-label="Cargando">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
