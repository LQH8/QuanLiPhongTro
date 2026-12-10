"use client";

import * as React from "react";
import type { StatusMeta } from "@smarthost/shared";
import { StatusBadge } from "@/components/ui/badge";

/**
 * StatusBadge that explains a change: when `status` changes after mount (e.g. Chưa thanh toán → Đã thanh toán),
 * the badge cross-fades and a single ring ripples out once. First render is static (nothing changed yet).
 * Status stays readable without motion: label + tone + dot, as always.
 */
export function AnimatedStatusBadge<K extends string>({
  status,
  map,
  className,
}: {
  status: K;
  map: Record<K, StatusMeta>;
  className?: string;
}) {
  const prev = React.useRef(status);
  const [changes, setChanges] = React.useState(0);
  React.useEffect(() => {
    if (prev.current !== status) {
      prev.current = status;
      setChanges((n) => n + 1);
    }
  }, [status]);

  return (
    <span className="relative inline-flex" data-status={status}>
      {changes > 0 ? (
        <span
          key={`ripple-${changes}`}
          aria-hidden
          className="pointer-events-none absolute inset-0 animate-ripple rounded-full border-2 border-current opacity-0"
          style={{ color: "var(--brand)" }}
        />
      ) : null}
      <span key={`badge-${changes}`} className={changes > 0 ? "animate-fade-in" : undefined}>
        <StatusBadge status={status} map={map} className={className} />
      </span>
    </span>
  );
}
