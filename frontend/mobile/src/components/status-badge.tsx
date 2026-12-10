import { duration } from "@smarthost/config";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeOut, LayoutAnimationConfig } from "react-native-reanimated";
import type { StatusMeta } from "@smarthost/shared";
import { fonts, toneColors, useTheme } from "@/theme";
import { AppText } from "./app-text";
import { ease, ReduceMotion } from "./motion/config";
import { useMotion } from "./motion";

/**
 * Status pill: dot + word on the tone's soft ground (never colour alone).
 * When the status changes on screen (e.g. "Chờ thanh toán" → "Đã thanh toán" after a refetch) the old pill fades out
 * while the new one fades in (`duration.fast`). First render does not animate. Reduced motion: instant swap.
 */
export function StatusBadge({ meta }: { meta: StatusMeta }) {
  const { colors, radius } = useTheme();
  const { reduced } = useMotion();
  const { fg, bg } = toneColors(meta.tone, colors);
  const pill = (
    <View style={[styles.badge, { backgroundColor: bg, borderRadius: radius.full }]}>
      <View style={[styles.dot, { backgroundColor: fg }]} />
      <AppText variant="caption" style={{ color: fg, fontFamily: fonts.semibold }}>
        {meta.label}
      </AppText>
    </View>
  );
  return (
    <View style={styles.slot} accessible accessibilityLabel={`Trạng thái: ${meta.label}`}>
      {reduced ? (
        pill
      ) : (
        // skipEntering: no fade on first render; skipExiting: no ghost when the whole badge/screen goes away
        <LayoutAnimationConfig skipEntering skipExiting>
          <Animated.View
            key={`${meta.tone}:${meta.label}`}
            entering={FadeIn.duration(duration.fast).easing(ease.enter).reduceMotion(ReduceMotion.Never)}
            exiting={FadeOut.duration(duration.fast).easing(ease.exit).reduceMotion(ReduceMotion.Never)}>
            {pill}
          </Animated.View>
        </LayoutAnimationConfig>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  slot: { alignSelf: "flex-start" },
  badge: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 3, alignSelf: "flex-start" },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
