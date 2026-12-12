import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Card — white, 16 px corners, tinted shadow. `interactive` lifts on hover; `accent` adds a coloured top rule that
 * tells what the card is about (money = success, utilities = coral/info, repairs = danger…).
 * (`marks` is accepted for backward compatibility and ignored.)
 */
const ACCENT = {
  brand: "before:bg-brand",
  success: "before:bg-success",
  warning: "before:bg-warning",
  danger: "before:bg-danger",
  info: "before:bg-info",
  coral: "before:bg-coral",
} as const;

export function Card({
  className,
  interactive,
  accent,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { marks?: boolean; interactive?: boolean; accent?: keyof typeof ACCENT }) {
  const { marks, ...rest } = props;
  void marks;
  return (
    <div
      className={cn(
        "relative min-w-0 rounded-2xl border border-border bg-surface shadow-card",
        interactive && "motion-lift",
        accent && "overflow-hidden before:absolute before:inset-x-0 before:top-0 before:h-1 before:content-['']",
        accent && ACCENT[accent],
        className,
      )}
      {...rest}
    />
  );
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
