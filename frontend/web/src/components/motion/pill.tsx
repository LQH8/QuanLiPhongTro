"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Sliding pill indicator: follows the active child of `containerRef` (matched by `selector`), gliding on the spring
 * curve (.pill-indicator in globals.css). Re-measures on resize and when the active item changes. The container
 * must be positioned (relative) — PillIndicator is absolutely placed inside it. Reduced motion:
 * the CSS rules make the glide instant.
 */
export function usePill(containerRef: React.RefObject<HTMLElement | null>, selector: string, deps: React.DependencyList = []) {
  const [box, setBox] = React.useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const measure = React.useCallback(() => {
    const root = containerRef.current;
    const el = root?.querySelector<HTMLElement>(selector);
    if (!root || !el) return setBox(null);
    // Layout offsets (not getBoundingClientRect): unaffected by ancestor transforms such as a dialog's pop-in scale.
    let x = 0;
    let y = 0;
    let node: HTMLElement | null = el;
    while (node && node !== root) {
      x += node.offsetLeft;
      y += node.offsetTop;
      const parent = node.offsetParent as HTMLElement | null;
      if (parent && parent !== root && !root.contains(parent)) {
        // root is not positioned: offsets are relative to an outer ancestor → subtract root's own offset
        x -= root.offsetLeft;
        y -= root.offsetTop;
        break;
      }
      node = parent;
    }
    setBox({ x, y, w: el.offsetWidth, h: el.offsetHeight });
  }, [containerRef, selector]);

  React.useLayoutEffect(() => {
    measure();
    // `deps` is the caller's re-measure trigger list (e.g. [pathname]); the rule cannot check a spread array.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measure, ...deps]);

  React.useEffect(() => {
    const root = containerRef.current;
    if (!root) return;
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    const mo = new MutationObserver(measure);
    mo.observe(root, { subtree: true, attributes: true, attributeFilter: ["data-state", "aria-current", "aria-selected", "data-active"] });
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, [containerRef, measure]);
  return box;
}

export function PillIndicator({ box, className }: { box: ReturnType<typeof usePill>; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("pill-indicator", className)}
      style={box ? { transform: `translate(${box.x}px, ${box.y}px)`, width: box.w, height: box.h, opacity: 1 } : { opacity: 0 }}
    />
  );
}
