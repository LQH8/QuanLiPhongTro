"use client";

import * as React from "react";
import { prefersReducedMotion } from "@/lib/motion";

/**
 * Scroll reveal for landing sections: fade + 16 px rise (320 ms), once, when the block first enters the viewport.
 * `group` staggers the direct children instead (40 ms apart, first 12 only). CSS lives in styles/marketing.css.
 *
 * Never hides content that is already on screen: only blocks still below the fold at mount are "armed"
 * (hidden until they intersect), so there is no flash on load, no layout shift, and server HTML / no-JS show
 * everything. Reduced motion: nothing is armed.
 */
export function Reveal({
  as: Tag = "div",
  group = false,
  className,
  children,
  ...rest
}: {
  as?: "div" | "ul" | "section" | "header";
  group?: boolean;
  className?: string;
  children: React.ReactNode;
} & Omit<React.HTMLAttributes<HTMLElement>, "className" | "children">) {
  const ref = React.useRef<HTMLElement>(null);

  React.useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined" || prefersReducedMotion()) return;
    if (el.getBoundingClientRect().top < window.innerHeight) return; // already visible: leave it alone
    el.dataset.reveal = "armed";
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          el.dataset.reveal = "shown";
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -10% 0px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      // unmounting mid-way (fast navigation) must never leave content hidden
      if (el.dataset.reveal === "armed") el.dataset.reveal = "shown";
    };
  }, []);

  return (
    <Tag
      ref={ref as React.Ref<never>}
      className={className}
      data-reveal-group={group ? "" : undefined}
      {...rest}
    >
      {children}
    </Tag>
  );
}
