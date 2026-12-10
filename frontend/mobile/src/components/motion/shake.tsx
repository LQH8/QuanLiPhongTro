import { distance, duration } from "@smarthost/config";
import { useCallback, type ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import { timing } from "./config";
import { useMotion } from "./motion-preference";

/**
 * One small horizontal shake (±`distance.shake`, once) to point at the field that needs fixing.
 * Always paired with the visible error text (and a warning haptic) — never the only signal.
 * Reduced motion: no movement.
 */
export function useShake() {
  const { reduced } = useMotion();
  const x = useSharedValue(0);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  const shake = useCallback(() => {
    if (reduced) return;
    x.set(
      withSequence(
        withTiming(distance.shake, timing(duration.instant / 2, "standard")),
        withTiming(-distance.shake, timing(duration.instant, "standard")),
        withTiming(0, timing(duration.instant / 2, "standard")),
      ),
    );
  }, [reduced, x]);
  return { style, shake };
}

export function ShakeView({
  style,
  animatedStyle,
  children,
}: {
  style?: StyleProp<ViewStyle>;
  animatedStyle: ReturnType<typeof useShake>["style"];
  children: ReactNode;
}) {
  return <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>;
}
