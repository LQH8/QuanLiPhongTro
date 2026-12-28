"use client";

import * as React from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

/** "In / Lưu PDF" → window.print() (the browser's "Save as PDF" destination). `auto` opens the dialog once on load. */
export function PrintButton({ auto = false }: { auto?: boolean }) {
  React.useEffect(() => {
    if (!auto) return;
    const t = window.setTimeout(() => window.print(), 400); // let fonts settle first
    return () => window.clearTimeout(t);
  }, [auto]);
  return (
    <Button type="button" onClick={() => window.print()} className="print:hidden">
      <Printer aria-hidden /> In / Lưu PDF
    </Button>
  );
}
