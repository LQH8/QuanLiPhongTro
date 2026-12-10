import { duration } from "@smarthost/config";
import { useEffect, useState } from "react";
import { StyleSheet, View, type DimensionValue } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { useTheme } from "@/theme";
import { linear } from "./config";
import { useMotion } from "./motion-preference";

/** Share of the placeholder width covered by the light band. */
const BAND = 0.4;

/**
 * Loading placeholder: a muted plate with one light band sweeping left → right (`duration.shimmer`, linear, UI thread).
 * The band is a plain semi-transparent theme colour — no gradient. Reduced motion: still plate, no loop.
 */
export function Skeleton({ height = 16, width = "100%", radius: r }: { height?: number; width?: DimensionValue; radius?: number }) {
  const { colors, radius, scheme } = useTheme();
  const { reduced } = useMotion();
  const [w, setW] = useState(0);
  const x = useSharedValue(0);

  useEffect(() => {
    if (reduced || w === 0) {
      cancelAnimation(x);
      return;
    }
    x.set(0);
    x.set(withRepeat(withTiming(1, linear(duration.shimmer)), -1, false));
    return () => cancelAnimation(x);
  }, [reduced, w, x]);

  const band = useAnimatedStyle(() => {
    const bandW = w * BAND;
    return { transform: [{ translateX: -bandW + x.get() * (w + bandW) }] };
  });

  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={[styles.plate, { height, width, backgroundColor: colors.surfaceMuted, borderRadius: r ?? radius.md }]}>
      {!reduced && w > 0 ? (
        <Animated.View
          style={[
            styles.band,
            { width: w * BAND, backgroundColor: scheme === "dark" ? colors.border : colors.surface, opacity: scheme === "dark" ? 0.35 : 0.6 },
            band,
          ]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  plate: { overflow: "hidden" },
  band: { position: "absolute", top: 0, bottom: 0, left: 0 },
});
