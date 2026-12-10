import { bezier, duration, spring, type EasingName } from "@smarthost/config";
import { Easing, ReduceMotion, type WithSpringConfig, type WithTimingConfig } from "react-native-reanimated";

/**
 * Reanimated configs built ONLY from packages/config/src/motion-tokens.ts.
 * Every config sets `reduceMotion: Never`: the reduce decision is made by `useMotion().reduced`
 * (OS switch combined with the in-app setting), so "Đầy đủ" can override the OS and "Giảm" can override it the other way.
 */
export const ease: Record<EasingName, ReturnType<typeof Easing.bezier>> = {
  standard: Easing.bezier(...bezier.standard),
  enter: Easing.bezier(...bezier.enter),
  exit: Easing.bezier(...bezier.exit),
  emphasized: Easing.bezier(...bezier.emphasized),
};

export function timing(ms: number = duration.base, curve: EasingName = "standard"): WithTimingConfig {
  return { duration: ms, easing: ease[curve], reduceMotion: ReduceMotion.Never };
}

/** Linear timing for loops (shimmer, loader) where an ease would read as a stutter at the seam. */
export function linear(ms: number): WithTimingConfig {
  return { duration: ms, easing: Easing.linear, reduceMotion: ReduceMotion.Never };
}

/** Token springs; overshoot is clamped so nothing bounces. */
export function springTo(kind: keyof typeof spring = "snappy"): WithSpringConfig {
  return { ...spring[kind], overshootClamping: true, reduceMotion: ReduceMotion.Never };
}

export { ReduceMotion };
