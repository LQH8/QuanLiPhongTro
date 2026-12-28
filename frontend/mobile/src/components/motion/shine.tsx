import { duration } from "@smarthost/config";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { linear } from "./config";
import { useMotion } from "./motion-preference";

/**
 * A light band that sweeps across its parent once, rests, and sweeps again (`duration.shine` per cycle) — reserved for
 * "Đã xác minh ngân hàng" (system-verified facts). Parent must clip (`overflow: hidden`). Reduced motion: nothing.
 */
export function Shine({ color }: { color: string }) {
  const { reduced } = useMotion();
  const [w, setW] = useState(0);
  const x = useSharedValue(0);
  useEffect(() => {
    if (reduced || w === 0) return;
    x.set(0);
    x.set(withRepeat(withSequence(withTiming(1, linear(duration.shine * 0.35)), withDelay(duration.shine * 0.65, withTiming(0, { duration: 0 }))), -1, false));
    return () => cancelAnimation(x);
  }, [reduced, w, x]);
  const band = useAnimatedStyle(() => ({ transform: [{ translateX: -30 + x.get() * (w + 60) }, { skewX: "-20deg" }] }));
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={StyleSheet.absoluteFill} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {!reduced && w > 0 ? <Animated.View style={[styles.band, { backgroundColor: color }, band]} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  band: { position: "absolute", top: 0, bottom: 0, width: 22, opacity: 0.45 },
});
