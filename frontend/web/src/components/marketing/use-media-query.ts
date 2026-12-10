"use client";

import { useSyncExternalStore } from "react";

/** Live `matchMedia` result. Server render and first hydration pass return `false` (motion stays off until known). */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** True when motion should be reduced: in-app switch (html[data-motion]) or the OS setting. Reactive to both. */
export function useReducedMotionPreference(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
      mq.addEventListener("change", onChange);
      const mo = new MutationObserver(onChange);
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
      return () => {
        mq.removeEventListener("change", onChange);
        mo.disconnect();
      };
    },
    () => {
      const pref = document.documentElement.dataset.motion;
      if (pref === "reduce") return true;
      if (pref === "full") return false;
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    },
    // server: assume reduced, so scroll-driven effects render their static end state until the client knows
    () => true,
  );
}
