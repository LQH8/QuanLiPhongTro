import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Page title: one short semibold heading, an optional context line, actions on the right.
 * Actions sit on the TITLE line on every page (top-aligned), whether or not an eyebrow/description follows —
 * bottom alignment put the button 36px lower on pages with an eyebrow (Khách thuê, Điện nước) than without (Phòng).
 */
export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  size = "page",
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  /** context line under the title (e.g. "Tòa A · Nhà trọ Cầu Giấy") */
  eyebrow?: string;
  size?: "page" | "hero";
}) {
  return (
    <div className="mb-6 flex animate-fade-up flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h1 className={cn("text-balance text-primary", size === "hero" ? "text-[30px] sm:text-[36px]" : "text-[26px] sm:text-[30px]")}>
          {title}
        </h1>
        {eyebrow ? <p className="mt-1 text-[15px] text-muted-foreground-subtle">{eyebrow}</p> : null}
        {description ? <p className="mt-1 max-w-2xl text-pretty text-[15px] text-muted-foreground-subtle">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
