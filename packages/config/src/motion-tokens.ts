/**
 * Homi motion tokens — the ONLY place animation timing is defined (docs/BRAND_GUIDELINE.md §Motion).
 * Web: mirrored as CSS variables in frontend/web/src/app/globals.css (--dur-*, --ease-*), and used by the `motion` library.
 * Mobile: consumed directly by Reanimated (`Easing.bezier(...bezier.standard)`, `withSpring(x, spring.snappy)`).
 *
 * Rules: every animation explains a change (new, moved, saved, paid, error). Animate transform/opacity only.
 * Micro 120–200 ms, panels 240–320 ms, hero 400–600 ms. Typing / row hover / Enter in meter entry ≤ 150 ms.
 * Reduced motion: movement becomes a plain fade (or nothing); never rely on motion alone to convey status.
 */

/** Durations in milliseconds. */
export const duration = {
  instant: 90,
  fast: 150,
  base: 220,
  slow: 320,
  hero: 560,
  /** number count-up on first load */
  count: 600,
  /** gauge / progress fill */
  fill: 700,
  /** logo draw-on intro */
  logoIntro: 1200,
  /** logo loader window pulse (one cycle) */
  loaderPulse: 900,
  /** skeleton shimmer sweep */
  shimmer: 1400,
  /** "new row" highlight fade-out */
  highlight: 1200,
  /** success check is shown, then the control returns to idle */
  successHold: 900,
  /** "paid" celebration: tick draw + confetti burst */
  celebrate: 1600,
  /** QR scanner beam, one sweep (loops while the camera is open) */
  scanSweep: 2200,
  /** verified-badge shine, one pass (then rests) */
  shine: 2600,
} as const;

/** Cubic-bezier control points [x1, y1, x2, y2]. */
export const bezier = {
  /** default for state changes that stay on screen — quick, decisive, spring-like settle (no overshoot) */
  standard: [0.22, 1, 0.36, 1],
  /** elements entering */
  enter: [0.22, 1, 0.36, 1],
  /** elements leaving (ease-in) */
  exit: [0.4, 0, 1, 1],
  /** hero / emphasis moments */
  emphasized: [0.16, 1, 0.3, 1],
} as const satisfies Record<string, readonly [number, number, number, number]>;

export type EasingName = keyof typeof bezier;

/** CSS `cubic-bezier()` strings for the same curves. */
export const easing = Object.fromEntries(
  Object.entries(bezier).map(([k, [a, b, c, d]]) => [k, `cubic-bezier(${a}, ${b}, ${c}, ${d})`]),
) as Record<EasingName, string>;

/** Springs for drag/drop, sheets, drawers, sliding pills. Tactile: a hint of bounce on `bouncy` only. */
export const spring = {
  snappy: { stiffness: 420, damping: 34, mass: 1 },
  gentle: { stiffness: 220, damping: 26, mass: 1 },
  bouncy: { stiffness: 380, damping: 22, mass: 1 },
} as const;

/** List choreography: 30–50 ms per item, at most 12 items animated (the rest appear instantly). */
export const stagger = {
  step: 40,
  tight: 20,
  max: 12,
} as const;

/** Distances in px (movement stays small: motion explains, it does not travel). */
export const distance = {
  page: 8,
  reveal: 16,
  lift: 3,
  shake: 4,
} as const;

/** Press feedback scale for buttons and tappable tiles. */
export const pressScale = 0.96;

/** Delay before a stagger item starts; items past `stagger.max` start immediately with the last slot's delay cap. */
export function staggerDelay(index: number, step: number = stagger.step): number {
  return Math.min(index, stagger.max) * step;
}

export const motion = { duration, bezier, easing, spring, stagger, distance, pressScale } as const;
