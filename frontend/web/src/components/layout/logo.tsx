import Link from "next/link";
import { cn } from "@/lib/utils";
import { LogoMark, type LogoMarkVariant } from "@/components/brand/logo-mark";

/** Homi "H" mark + wordmark. `inverted` for dark grounds; `variant="draw"` for the one-time intro (landing hero). */
export function Logo({
  inverted = false,
  variant = "static",
  className,
}: {
  inverted?: boolean;
  variant?: LogoMarkVariant;
  className?: string;
}) {
  return (
    <Link href="/" className={cn("flex shrink-0 items-center gap-2", className)} aria-label="Homi — trang chủ">
      <LogoMark variant={variant} className={cn("size-9", inverted ? "text-sidebar-strong" : "text-primary")} />
      <span className={cn("whitespace-nowrap font-display text-[21px] font-extrabold tracking-tight", inverted ? "text-sidebar-strong" : "text-primary")}>
        Homi
      </span>
    </Link>
  );
}
