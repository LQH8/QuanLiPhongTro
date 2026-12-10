import * as React from "react";
import { Inbox, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { IconTile } from "./icon-tile";

/** Empty state: an icon, what is missing, and the next action. Fades in (explains "nothing here" after a filter). */
export function EmptyState({
  icon = Inbox,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex animate-fade-in flex-col items-center justify-center px-6 py-12 text-center", className)}>
      <IconTile icon={icon} tone="gray" size="lg" />
      <h3 className="mt-4 text-[17px] font-semibold text-foreground">{title}</h3>
      {description ? <p className="mt-1 max-w-sm text-[15px] text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  title = "Không tải được dữ liệu",
  description,
  action,
}: {
  title?: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div role="alert" className="flex animate-fade-in flex-col items-center justify-center rounded-xl border border-danger/30 bg-danger-soft px-6 py-10 text-center">
      <IconTile icon={TriangleAlert} tone="red" size="lg" className="bg-surface" />
      <h3 className="mt-4 text-[17px] font-semibold text-foreground">{title}</h3>
      {description ? <p className="mt-1 max-w-md text-[15px] text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
