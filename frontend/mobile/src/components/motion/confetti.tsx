import { duration } from "@smarthost/config";
import { useEffect, useMemo } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { useTheme } from "@/theme";
import { timing } from "./config";
import { useMotion } from "./motion-preference";

/** Deterministic pseudo-random (stable across renders, no Math.random in render). */
function rand(seed: number) {
  const x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

type Piece = { x: number; drift: number; fall: number; rot: number; size: number; delay: number; color: string; round: boolean };

function PieceView({ p, progress }: { p: Piece; progress: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const t = Math.max(0, Math.min(1, (progress.get() - p.delay) / (1 - p.delay)));
    return {
      opacity: t <= 0 ? 0 : 1 - t * t,
      transform: [{ translateX: p.drift * t }, { translateY: -40 + p.fall * t }, { rotate: `${p.rot * t}deg` }],
    };
  });
  return (
    <Animated.View
      style={[
        styles.piece,
        { left: p.x, width: p.size, height: p.round ? p.size : p.size * 1.8, borderRadius: p.round ? p.size / 2 : 2, backgroundColor: p.color },
        style,
      ]}
    />
  );
}

/**
 * One confetti burst (`duration.celebrate`) over its parent — only for "Đã thanh toán". Decorative: hidden from screen
 * readers, never blocks touches. Reduced motion: nothing (the paid text + tick carry the status).
 */
export function Confetti({ pieces = 28, play = true }: { pieces?: number; play?: boolean }) {
  const { reduced } = useMotion();
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const progress = useSharedValue(0);
  const items = useMemo<Piece[]>(() => {
    const palette = [colors.confetti1, colors.confetti2, colors.confetti3, colors.confetti4, colors.confetti5];
    return Array.from({ length: pieces }, (_, i) => ({
      x: rand(i + 1) * width,
      drift: (rand(i + 7) - 0.5) * 120,
      fall: height * (0.45 + rand(i + 3) * 0.4),
      rot: (rand(i + 11) - 0.5) * 720,
      size: 6 + rand(i + 5) * 6,
      delay: rand(i + 13) * 0.25,
      color: palette[i % palette.length] as string,
      round: i % 3 === 0,
    }));
  }, [pieces, width, height, colors]);

  useEffect(() => {
    if (!play || reduced) return;
    progress.set(0);
    progress.set(withTiming(1, timing(duration.celebrate, "standard")));
  }, [play, reduced, progress]);

  if (!play || reduced) return null;
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={StyleSheet.absoluteFill}>
      {items.map((p, i) => (
        <PieceView key={i} p={p} progress={progress} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  piece: { position: "absolute", top: 0 },
});
