import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** Server-side pagination via ?page=N; keeps other query params. */
export function Pagination({ page, pageCount, total, basePath, params }: { page: number; pageCount: number; total: number; basePath: string; params: Record<string, string | undefined> }) {
  if (pageCount <= 1) return <p className="px-4 py-3 text-sm text-muted-foreground-subtle">{total} bản ghi</p>;
  const href = (p: number) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v && k !== "page") sp.set(k, v);
    if (p > 1) sp.set("page", String(p));
    const q = sp.toString();
    return q ? `${basePath}?${q}` : basePath;
  };
  const linkCls = "inline-flex h-10 items-center gap-1 rounded-lg border border-border-strong px-3 text-sm hover:bg-surface-muted active:bg-border";
  return (
    <nav aria-label="Phân trang" className="flex items-center justify-between gap-3 border-t border-border px-4 py-3">
      <p className="text-sm text-muted-foreground-subtle">
        Trang {page}/{pageCount} · {total} bản ghi
      </p>
      <div className="flex gap-2">
        {page > 1 ? (
          <Link href={href(page - 1)} className={linkCls}>
            <ChevronLeft className="size-4" /> Trước
          </Link>
        ) : (
          <span className={cn(linkCls, "pointer-events-none opacity-40")} aria-disabled>
            <ChevronLeft className="size-4" /> Trước
          </span>
        )}
        {page < pageCount ? (
          <Link href={href(page + 1)} className={linkCls}>
            Sau <ChevronRight className="size-4" />
          </Link>
        ) : (
          <span className={cn(linkCls, "pointer-events-none opacity-40")} aria-disabled>
            Sau <ChevronRight className="size-4" />
          </span>
        )}
      </div>
    </nav>
  );
}

export function paginate<T>(rows: T[], pageParam: string | undefined, pageSize = 20) {
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(pageCount, Math.max(1, Number(pageParam) || 1));
  return { page, pageCount, total: rows.length, items: rows.slice((page - 1) * pageSize, page * pageSize) };
}
