import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Children fade + rise one after another (40 ms apart, max 12 animated). Pure CSS (.motion-stagger in
 * globals.css): works in Server Components and before hydration. `tight` = 20 ms (command lists, chips).
 */
export function Stagger({
  as: Tag = "div",
  tight = false,
  className,
  children,
  ...rest
}: {
  as?: "div" | "ul" | "ol" | "section" | "tbody";
  tight?: boolean;
  className?: string;
  children: React.ReactNode;
} & Omit<React.HTMLAttributes<HTMLElement>, "className" | "children">) {
  return (
    <Tag className={cn("motion-stagger", tight && "motion-stagger-tight", className)} {...rest}>
      {children}
    </Tag>
  );
}

/** Single element entering: fade + 8 px rise (220 ms ease-out), optional delay in ms. */
export function FadeIn({
  delay = 0,
  className,
  children,
}: {
  delay?: number;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("animate-fade-up", className)} style={delay ? { animationDelay: `${delay}ms` } : undefined}>
      {children}
    </div>
  );
}
