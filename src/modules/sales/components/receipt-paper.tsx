"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

const MM_PER_PIXEL = 25.4 / 96;

/**
 * Sizes the printed page like the ticket: CSS has no "80mm wide, as long as
 * needed", so the length is measured. Covers the browser's own print command too.
 */
export function ReceiptPaper({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [heightMm, setHeightMm] = useState(297);

  useLayoutEffect(() => {
    const paper = ref.current!;
    const observer = new ResizeObserver(() => {
      // The extra millimetres keep rounding from starting a second page.
      setHeightMm(Math.ceil(paper.offsetHeight * MM_PER_PIXEL) + 2);
    });
    observer.observe(paper);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <style>{`@page { size: 80mm ${heightMm}mm; margin: 0 }`}</style>
      <div ref={ref} className="mx-auto w-[80mm] max-w-full border print:mx-0 print:border-transparent">
        {children}
      </div>
    </>
  );
}
