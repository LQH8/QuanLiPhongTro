import * as React from "react";
import { cn } from "@/lib/utils";

/** Page title: one short semibold heading, an optional context line, actions on the right. */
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
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className={cn("text-balance font-semibold tracking-tight text-foreground", size === "hero" ? "text-[28px] sm:text-[32px]" : "text-2xl sm:text-[28px]")}>
          {title}
        </h1>
        {eyebrow ? <p className="mt-1 text-[15px] text-muted-foreground-subtle">{eyebrow}</p> : null}
        {description ? <p className="mt-1 max-w-2xl text-pretty text-[15px] text-muted-foreground-subtle">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
