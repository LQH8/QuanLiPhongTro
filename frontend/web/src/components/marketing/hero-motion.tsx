"use client";

import * as React from "react";
import { motion, useScroll, useTransform } from "motion/react";
import { distance } from "@smarthost/config";
import { prefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { useMediaQuery, useReducedMotionPreference } from "./use-media-query";

const DESKTOP_POINTER = "(min-width: 1024px) and (hover: hover) and (pointer: fine)";

/**
 * Soft teal glow that follows the cursor behind the hero (desktop + fine pointer only). The position is written
 * to CSS variables once per animation frame and applied as a transform; the gradient lives in styles/marketing.css.
 * Touch, small screens and reduced motion: nothing is attached and the CSS hides the element.
 */
export function HeroGlow() {
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const glow = ref.current;
    const host = glow?.parentElement;
    if (!glow || !host) return;
    const mq = window.matchMedia(DESKTOP_POINTER);
    let raf = 0;
    let x = 0;
    let y = 0;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || !mq.matches || prefersReducedMotion()) return;
      const r = host.getBoundingClientRect();
      x = e.clientX - r.left;
      y = e.clientY - r.top;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        glow.style.setProperty("--glow-x", `${x}px`);
        glow.style.setProperty("--glow-y", `${y}px`);
        glow.dataset.active = "";
      });
    };
    const onLeave = () => {
      delete glow.dataset.active;
    };
    host.addEventListener("pointermove", onMove, { passive: true });
    host.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(raf);
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return <div ref={ref} aria-hidden className="hero-glow" />;
}

/**
 * Product mockup entrance (CSS `.hero-rise`: fade + 16 px rise after the headline) plus a slight scroll parallax:
 * as the hero scrolls away the mockup lags by up to 32 px. Desktop only; off under reduced motion
 * (static position). transform only, so no layout shift.
 */
export function HeroParallax({ children, className }: { children: React.ReactNode; className?: string }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const desktop = useMediaQuery("(min-width: 1024px)");
  const reduce = useReducedMotionPreference();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [0, distance.reveal * 2]);
  const enabled = desktop && !reduce;

  return (
    // entrance animation on the wrapper, parallax on the child: a filled CSS animation would override motion's transform
    <div ref={ref} className={cn("hero-rise", className)}>
      <motion.div style={{ y: enabled ? y : 0 }}>{children}</motion.div>
    </div>
  );
}
