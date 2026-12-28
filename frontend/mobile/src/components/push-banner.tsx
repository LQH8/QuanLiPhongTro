import { duration } from "@smarthost/config";
import { X } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { elevation, useTheme } from "@/theme";
import { AppText } from "./app-text";
import { springTo, timing } from "./motion/config";
import { haptics, LogoMark, useMotion } from "./motion";

export interface PushPreview {
  title: string;
  body: string;
}

/**
 * In-app preview of a push notification: slides down from the top edge (spring), stays `autoHideMs`, then slides away.
 * Tap = open; ✕ = dismiss. Announced politely to screen readers. Reduced motion: fades instead of sliding.
 */
export function PushBanner({ push, onPress, onDismiss, autoHideMs = 6000 }: { push: PushPreview | null; onPress?: () => void; onDismiss: () => void; autoHideMs?: number }) {
  const { colors, radius } = useTheme();
  const { reduced } = useMotion();
  const insets = useSafeAreaInsets();
  const y = useSharedValue(-160);
  const opacity = useSharedValue(0);
  // keep the last message on screen while it slides away (render-time "previous props" pattern)
  const [shown, setShown] = useState<PushPreview | null>(push);
  if (push && push !== shown) setShown(push);

  useEffect(() => {
    if (!push) return;
    haptics.light();
    if (reduced) {
      y.set(0);
      opacity.set(withTiming(1, timing(duration.fast)));
    } else {
      opacity.set(1);
      y.set(-160);
      y.set(withSpring(0, springTo("gentle")));
    }
    const t = setTimeout(onDismiss, autoHideMs);
    return () => clearTimeout(t);
  }, [push, reduced, y, opacity, onDismiss, autoHideMs]);

  useEffect(() => {
    if (push) return;
    if (reduced) opacity.set(withTiming(0, timing(duration.fast, "exit")));
    else y.set(withTiming(-160, timing(duration.base, "exit")));
  }, [push, reduced, y, opacity]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.get(), transform: [{ translateY: y.get() }] }));
  if (!shown) return null;
  return (
    <Animated.View pointerEvents={push ? "box-none" : "none"} style={[styles.wrap, { top: insets.top + 8 }, style]}>
      <View
        accessibilityLiveRegion="polite"
        style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.xl }, elevation(colors, 3)]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Thông báo Homi: ${shown.title}. ${shown.body}`}
          onPress={() => {
            onDismiss();
            onPress?.();
          }}
          style={({ pressed }) => [styles.main, { opacity: pressed ? 0.7 : 1 }]}>
          <View style={[styles.app, { backgroundColor: colors.hero }]}>
            <LogoMark size={26} color={colors.heroForeground} />
          </View>
          <View style={styles.text}>
            <AppText variant="caption" tone="muted" numberOfLines={1}>
              Homi · bây giờ
            </AppText>
            <AppText variant="bodyStrong" numberOfLines={1}>
              {shown.title}
            </AppText>
            <AppText variant="caption" numberOfLines={2}>
              {shown.body}
            </AppText>
          </View>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Đóng thông báo" hitSlop={10} onPress={onDismiss} style={styles.close}>
          <X size={18} color={colors.textMutedSubtle} strokeWidth={2} />
        </Pressable>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 12, right: 12, zIndex: 50 },
  card: { flexDirection: "row", alignItems: "center", gap: 4, padding: 12, borderWidth: 1 },
  main: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
  app: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  text: { flex: 1, gap: 1 },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginRight: -8 },
});
