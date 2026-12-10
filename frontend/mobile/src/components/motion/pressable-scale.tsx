import { pressScale } from "@smarthost/config";
import { useState } from "react";
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { springTo } from "./config";
import { haptics, type HapticKind } from "./haptics";
import { useMotion } from "./motion-preference";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface PressableScaleProps extends Omit<PressableProps, "style"> {
  style?: StyleProp<ViewStyle> | ((state: { pressed: boolean }) => StyleProp<ViewStyle>);
  /** Haptic on press (fires with the action, never delays it). */
  haptic?: HapticKind;
}

/**
 * Pressable that dips to `pressScale` with the snappy spring while held (UI thread).
 * Reduced motion: no scale; the pressed colour from `style` still shows the press.
 */
export function PressableScale({ style, haptic, onPressIn, onPressOut, onPress, disabled, ...rest }: PressableScaleProps) {
  const { reduced } = useMotion();
  const scale = useSharedValue(1);
  const [pressed, setPressed] = useState(false);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  const resolved = typeof style === "function" ? style({ pressed }) : style;
  return (
    <AnimatedPressable
      disabled={disabled}
      onPressIn={(e) => {
        setPressed(true);
        if (!reduced) scale.set(withSpring(pressScale, springTo("snappy")));
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        setPressed(false);
        scale.set(reduced ? 1 : withSpring(1, springTo("snappy")));
        onPressOut?.(e);
      }}
      onPress={(e) => {
        if (haptic && !disabled) haptics[haptic]();
        onPress?.(e);
      }}
      style={[resolved, animated]}
      {...rest}
    />
  );
}
