import { duration } from "@smarthost/config";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { fonts, useTheme } from "@/theme";
import { HeroPattern } from "./hero-card";
import { LogoMark, useMotion } from "./motion";
import { timing } from "./motion/config";

/**
 * Branded splash: deep pine ground, the H mark drawing itself with the warm lit window, then the wordmark and tagline
 * rise in. Shown while the session/onboarding state loads. Reduced motion: static mark, text fades.
 */
export function BrandSplash() {
  const { colors } = useTheme();
  const { reduced } = useMotion();
  const text = useSharedValue(0);
  useEffect(() => {
    text.set(withDelay(reduced ? 0 : duration.hero, withTiming(1, timing(duration.slow, "enter"))));
  }, [reduced, text]);
  const rise = useAnimatedStyle(() => ({ opacity: text.get(), transform: [{ translateY: reduced ? 0 : (1 - text.get()) * 12 }] }));
  return (
    <View style={[styles.root, { backgroundColor: colors.splash }]} accessible accessibilityRole="progressbar" accessibilityLabel="Homi, đang tải">
      <HeroPattern color={colors.heroPattern} window={colors.window} />
      <View style={[styles.mark, { backgroundColor: colors.hero }]}>
        <LogoMark variant="draw" size={72} color={colors.heroForeground} />
      </View>
      <Animated.View style={[styles.text, rise]}>
        <Animated.Text style={[styles.word, { color: colors.heroForeground, fontFamily: fonts.display }]}>Homi</Animated.Text>
        <Animated.Text style={[styles.tagline, { color: colors.heroMuted, fontFamily: fonts.medium }]}>Nhà trọ gọn gàng, tiền về rõ ràng</Animated.Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: "center", justifyContent: "center", gap: 20 },
  mark: { width: 112, height: 112, borderRadius: 32, alignItems: "center", justifyContent: "center" },
  text: { alignItems: "center", gap: 6 },
  word: { fontSize: 40, lineHeight: 46, letterSpacing: -1 },
  tagline: { fontSize: 16, lineHeight: 22 },
});
