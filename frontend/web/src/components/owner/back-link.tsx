import Link from "next/link";
import { ChevronLeft } from "lucide-react";

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="-ml-2 mb-2 inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-[15px] font-medium text-muted-foreground-subtle hover:bg-surface-muted hover:text-foreground">
      <ChevronLeft className="size-5" aria-hidden /> {children}
    </Link>
  );
}
