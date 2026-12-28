"use client";

import { Printer } from "lucide-react";
import { Button } from "@/shared/ui/button";

export function PrintButton() {
  return (
    <Button onClick={() => window.print()} className="print:hidden">
      <Printer /> Imprimir
    </Button>
  );
}
