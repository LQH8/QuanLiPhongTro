"use client";

import * as React from "react";

/**
 * Dev-only frame-rate meter. Renders nothing in production builds.
 * Turn on with ?fps=1 (remembered in sessionStorage); ?fps=0 turns it off.
 * Overdraw: Chrome DevTools › Rendering › "Paint flashing" / "Layer borders" (not reproducible from JS).
 */
export function FpsOverlay() {
  const [fps, setFps] = React.useState<number | null>(null);

  React.useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const q = new URLSearchParams(location.search).get("fps");
    if (q === "1") sessionStorage.setItem("homi-fps", "1");
    if (q === "0") sessionStorage.removeItem("homi-fps");
    if (sessionStorage.getItem("homi-fps") !== "1") return;
    let raf = 0;
    let frames = 0;
    let last = performance.now();
    const loop = (now: number) => {
      frames++;
      if (now - last >= 500) {
        setFps(Math.round((frames * 1000) / (now - last)));
        frames = 0;
        last = now;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  if (process.env.NODE_ENV === "production" || fps === null) return null;
  return (
    <div
      aria-hidden
      className={`pointer-events-none fixed bottom-3 left-3 z-[100] rounded-md px-2 py-1 font-mono text-xs font-semibold tabular-nums shadow-pop ${
        fps >= 55 ? "bg-success-strong text-on-strong" : fps >= 40 ? "bg-warning-strong text-on-strong" : "bg-danger-strong text-on-strong"
      }`}
    >
      {fps} fps
    </div>
  );
}
