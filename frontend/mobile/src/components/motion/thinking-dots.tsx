import { duration } from "@smarthost/config";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { linear } from "./config";
import { useMotion } from "./motion-preference";

function Dot({ color, delay }: { color: string; delay: number }) {
  const { reduced } = useMotion();
  const v = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    v.set(withDelay(delay, withRepeat(withSequence(withTiming(1, linear(duration.slow)), withTiming(0, linear(duration.slow))), -1, false)));
    return () => cancelAnimation(v);
  }, [reduced, delay, v]);
  const style = useAnimatedStyle(() => ({ opacity: 0.35 + 0.65 * v.get(), transform: [{ translateY: -4 * v.get() }] }));
  return <Animated.View style={[styles.dot, { backgroundColor: color }, reduced ? { opacity: 0.7 } : style]} />;
}

/** "AI is thinking": three dots rising in turn. Decorative — pair it with a text label. Reduced motion: still dots. */
export function ThinkingDots({ color }: { color: string }) {
  return (
    <View style={styles.row} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {[0, 1, 2].map((i) => (
        <Dot key={i} color={color} delay={i * duration.fast} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 5, height: 16 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
