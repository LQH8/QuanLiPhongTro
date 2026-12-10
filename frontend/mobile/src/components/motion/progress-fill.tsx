import { duration } from "@smarthost/config";
import { useEffect } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useTheme } from "@/theme";
import { timing } from "./config";
import { useMotion } from "./motion-preference";

export interface ProgressFillProps {
  /** 0…1 (clamped). */
  ratio: number;
  /** Spoken label, e.g. "Đã trả 1.500.000 ₫ trên 3.000.000 ₫". The bar never carries meaning on its own. */
  accessibilityLabel: string;
  /** Fill colour (default success). */
  color?: string;
  height?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Horizontal bar that fills with `scaleX` from the left edge (UI thread, `duration.fill`, ease-out).
 * Reduced motion: drawn at its final width.
 */
export function ProgressFill({ ratio, accessibilityLabel, color, height = 8, style }: ProgressFillProps) {
  const { colors, radius } = useTheme();
  const { reduced } = useMotion();
  const target = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
  const scale = useSharedValue(reduced ? target : 0);

  useEffect(() => {
    scale.set(reduced ? target : withTiming(target, timing(duration.fill, "enter")));
  }, [target, reduced, scale]);

  const fill = useAnimatedStyle(() => ({ transform: [{ scaleX: scale.get() }] }));

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(target * 100) }}
      style={[styles.track, { height, borderRadius: radius.full, backgroundColor: colors.surfaceMuted }, style]}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.origin, { backgroundColor: color ?? colors.success, borderRadius: radius.full }, fill]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { overflow: "hidden", alignSelf: "stretch" },
  origin: { transformOrigin: "left center" },
});
