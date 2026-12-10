import { distance, duration, staggerDelay } from "@smarthost/config";
import type { ReactNode } from "react";
import { Platform, type StyleProp, type ViewStyle } from "react-native";
import Animated, { FadeIn as ReanimatedFadeIn, FadeInDown } from "react-native-reanimated";
import { ease, ReduceMotion } from "./config";
import { useMotion } from "./motion-preference";

/**
 * Entering animation for the i-th item of a list/grid:
 * full  → fade + rise `distance.page`, `duration.base`, ease-out, delayed `staggerDelay(i)` (items past `stagger.max` share the cap)
 * reduced → plain fade, no delay, no movement.
 */
export function useEntering(index = 0) {
  const { reduced } = useMotion();
  if (reduced) return ReanimatedFadeIn.duration(duration.fast).reduceMotion(ReduceMotion.Never);
  // Web: Reanimated turns `withInitialValues` into a custom keyframe whose cleanup pins the element to
  // `position: absolute` (rows then overlap / lists collapse), so the web build gets the same stagger as a plain fade.
  if (Platform.OS === "web") {
    return ReanimatedFadeIn.duration(duration.base).delay(staggerDelay(index)).easing(ease.enter).reduceMotion(ReduceMotion.Never);
  }
  return FadeInDown.duration(duration.base)
    .delay(staggerDelay(index))
    .easing(ease.enter)
    .withInitialValues({ opacity: 0, transform: [{ translateY: distance.page }] })
    .reduceMotion(ReduceMotion.Never);
}

export interface FadeInProps {
  children: ReactNode;
  /** Position in the list for the stagger delay (0 = no delay). */
  index?: number;
  style?: StyleProp<ViewStyle>;
}

/** Fades (and gently rises) its children in when they first mount. Never re-plays on re-render. */
export function FadeIn({ children, index = 0, style }: FadeInProps) {
  const entering = useEntering(index);
  return (
    <Animated.View entering={entering} style={style}>
      {children}
    </Animated.View>
  );
}
