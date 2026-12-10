import { bezier, type EasingName } from "@smarthost/config";

/**
 * Pure motion helpers (no DOM) — unit-tested in motion.test.ts.
 * Curves come from packages/config motion tokens; nothing here hard-codes timing.
 */

/** Solve a CSS cubic-bezier(x1, y1, x2, y2) for progress t ∈ [0, 1] (Newton–Raphson with bisection fallback). */
export function cubicBezier([x1, y1, x2, y2]: readonly [number, number, number, number]): (t: number) => number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (s: number) => ((ax * s + bx) * s + cx) * s;
  const sampleY = (s: number) => ((ay * s + by) * s + cy) * s;
  const slopeX = (s: number) => (3 * ax * s + 2 * bx) * s + cx;

  return (t: number) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let s = t;
    for (let i = 0; i < 8; i++) {
      const err = sampleX(s) - t;
      if (Math.abs(err) < 1e-6) return sampleY(s);
      const d = slopeX(s);
      if (Math.abs(d) < 1e-6) break;
      s -= err / d;
    }
    let lo = 0;
    let hi = 1;
    s = t;
    for (let i = 0; i < 30; i++) {
      const x = sampleX(s);
      if (Math.abs(x - t) < 1e-6) break;
      if (x < t) lo = s;
      else hi = s;
      s = (lo + hi) / 2;
    }
    return sampleY(s);
  };
}

const cache = new Map<EasingName, (t: number) => number>();
export function easingFn(name: EasingName): (t: number) => number {
  let fn = cache.get(name);
  if (!fn) {
    fn = cubicBezier(bezier[name]);
    cache.set(name, fn);
  }
  return fn;
}

/**
 * Value shown by a count-up at progress t. Always an integer (VND has no decimals), never overshoots the
 * target, and lands exactly on `to` at t = 1 — so the final frame equals the server-rendered amount.
 */
export function countUpValue(from: number, to: number, t: number, easing: EasingName = "enter"): number {
  if (t >= 1) return to;
  if (t <= 0) return from;
  const v = from + (to - from) * easingFn(easing)(t);
  const rounded = Math.round(v);
  return to >= from ? Math.min(rounded, to) : Math.max(rounded, to);
}

/** True when motion should be reduced: in-app switch first ("reduce"/"full"), then the OS setting. */
export function prefersReducedMotion(): boolean {
  if (typeof document === "undefined") return false;
  const pref = document.documentElement.dataset.motion;
  if (pref === "reduce") return true;
  if (pref === "full") return false;
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

export const MOTION_STORAGE_KEY = "homi-motion";
export type MotionPreference = "system" | "reduce" | "full";

/** Pre-paint script for app/layout.tsx: mirrors the stored preference onto <html data-motion> (no flash of motion). */
export const motionScript = `(function(){try{var m=localStorage.getItem('${MOTION_STORAGE_KEY}');if(m==='reduce'||m==='full')document.documentElement.dataset.motion=m}catch(e){}})()`;
