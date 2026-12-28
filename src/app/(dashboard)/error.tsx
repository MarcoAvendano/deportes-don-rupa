"use client";

import { Button } from "@/shared/ui/button";

export default function DashboardError({ retry }: { error: Error; retry: () => void }) {
  return (
    <div className="grid place-items-center gap-3 py-24 text-center">
      <h1 className="text-lg font-semibold">No se pudo cargar la página</h1>
      <p className="text-sm text-muted-foreground">Revisa tu conexión e inténtalo de nuevo.</p>
      <Button onClick={() => retry()}>Reintentar</Button>
    </div>
  );
}
