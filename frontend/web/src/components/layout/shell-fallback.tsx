import { Skeleton } from "@/components/ui/skeleton";

export function ShellFallback() {
  return (
    <div className="min-h-dvh" role="status" aria-live="polite">
      <span className="sr-only">Đang tải…</span>
      <div className="fixed inset-y-0 left-0 hidden w-[248px] space-y-3 border-r border-border bg-surface p-5 lg:block">
        <Skeleton className="h-9 w-36" />
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </div>
      <div className="lg:pl-[248px]">
        <div className="mx-auto max-w-[1200px] space-y-5 px-4 py-6 sm:px-6 lg:px-8">
          <Skeleton className="h-10 w-56" />
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-32 rounded-2xl" />
            ))}
          </div>
          <Skeleton className="h-72 rounded-xl" />
        </div>
      </div>
    </div>
  );
}
