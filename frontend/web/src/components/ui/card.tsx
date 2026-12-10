import * as React from "react";
import { cn } from "@/lib/utils";

/** Card — white, softly rounded, one gentle shadow. (`marks` is accepted for backward compatibility and ignored.) */
export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement> & { marks?: boolean }) {
  const { marks, ...rest } = props;
  void marks;
  return <div className={cn("min-w-0 rounded-xl border border-border bg-surface shadow-card", className)} {...rest} />;
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-wrap items-center justify-between gap-3 px-5 pb-1 pt-5", className)} {...props} />;
}

/** Card heading: short, sentence case, semibold. */
export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={cn("flex items-center gap-2 text-[17px] font-semibold text-foreground", className)} {...props} />;
}

export function CardDescription({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("mt-0.5 text-sm text-muted-foreground", className)} {...props} />;
}

export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("px-5 py-4", className)} {...props} />;
}

export function CardFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex items-center gap-2 border-t border-border px-5 py-3", className)} {...props} />;
}
