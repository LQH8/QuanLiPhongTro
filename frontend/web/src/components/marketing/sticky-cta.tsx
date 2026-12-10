"use client";

import * as React from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Sign-up bar that slides up once the visitor has scrolled past the hero (IntersectionObserver, no scroll
 * listener). It steps away again when the closing "Dùng thử miễn phí" section comes into view — that section
 * carries the same actions, so the bar never covers the end of the page or the footer. Dismissible for the visit.
 * Hidden state is `inert` (no focus, not read). Reduced motion: appears without sliding (globals.css).
 */
export function StickyCta({ heroId, endId }: { heroId: string; endId: string }) {
  const [pastHero, setPastHero] = React.useState(false);
  const [atEnd, setAtEnd] = React.useState(false);
  const [dismissed, setDismissed] = React.useState(false);

  React.useEffect(() => {
    const hero = document.getElementById(heroId);
    const end = document.getElementById(endId);
    const observers: IntersectionObserver[] = [];
    if (hero) {
      const io = new IntersectionObserver(([e]) => {
        if (e) setPastHero(!e.isIntersecting && e.boundingClientRect.top < 0);
      });
      io.observe(hero);
      observers.push(io);
    }
    if (end) {
      const io = new IntersectionObserver(([e]) => {
        if (e) setAtEnd(e.isIntersecting || e.boundingClientRect.top < 0);
      });
      io.observe(end);
      observers.push(io);
    }
    return () => observers.forEach((io) => io.disconnect());
  }, [heroId, endId]);

  const visible = pastHero && !atEnd && !dismissed;

  return (
    <div
      data-testid="sticky-cta"
      data-visible={visible}
      inert={!visible}
      aria-hidden={!visible || undefined}
      className={cn(
        "fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] shadow-pop transition-[translate,opacity] duration-[var(--dur-slow)] ease-[var(--ease-emphasized)]",
        visible ? "translate-y-0 opacity-100" : "translate-y-full opacity-0",
      )}
    >
      <div className="mx-auto flex max-w-[1200px] items-center gap-3 px-4 py-2.5 sm:px-6 lg:px-8">
        <p className="hidden min-w-0 flex-1 text-[15px] font-medium text-foreground sm:block">Thử Homi cho khu trọ của bạn.</p>
        <Link href="/register" className={cn(buttonVariants({ size: "md" }), "flex-1 sm:flex-none")}>
          Dùng miễn phí
        </Link>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Đóng"
          className="motion-press inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-surface-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <X className="size-5" aria-hidden />
        </button>
      </div>
    </div>
  );
}
