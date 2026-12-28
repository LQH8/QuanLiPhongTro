import { duration } from "@smarthost/config";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { timing } from "./config";
import { useMotion } from "./motion-preference";

/**
 * Scanner beam: a bright line with a soft trailing band sweeping top ↔ bottom (`duration.scanSweep`, loops while
 * mounted). Decorative only. Reduced motion: no beam (the frame + instruction text remain).
 */
export function ScanBeam({ color, active = true }: { color: string; active?: boolean }) {
  const { reduced } = useMotion();
  const [h, setH] = useState(0);
  const y = useSharedValue(0);

  useEffect(() => {
    if (reduced || !active || h === 0) {
      cancelAnimation(y);
      return;
    }
    y.set(0);
    y.set(withRepeat(withTiming(1, timing(duration.scanSweep / 2, "standard")), -1, true));
    return () => cancelAnimation(y);
  }, [reduced, active, h, y]);

  const beam = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() * Math.max(0, h - 24) }] }));

  return (
    <View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={StyleSheet.absoluteFill}
      onLayout={(e) => setH(e.nativeEvent.layout.height)}>
      {!reduced && active && h > 0 ? (
        <Animated.View style={[styles.wrap, beam]}>
          <View style={[styles.glow, { backgroundColor: color }]} />
          <View style={[styles.line, { backgroundColor: color }]} />
          <View style={[styles.glow, { backgroundColor: color }]} />
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 8, right: 8, top: 0, height: 24, justifyContent: "center" },
  glow: { height: 9, opacity: 0.16, borderRadius: 6 },
  line: { height: 3, borderRadius: 2, opacity: 0.95 },
});
