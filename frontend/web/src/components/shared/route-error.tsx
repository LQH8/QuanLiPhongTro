"use client";

import { useEffect } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/states";

/** Shared error boundary body. Server error messages are hidden in production by Next.js; we show guidance instead. */
export function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <ErrorState
      description={`Thử lại sau ít phút.${error.digest ? ` Mã lỗi: ${error.digest}` : ""}`}
      action={
        <Button variant="outline" onClick={reset}>
          <RotateCcw /> Thử lại
        </Button>
      }
    />
  );
}
