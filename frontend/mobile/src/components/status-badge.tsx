import { duration } from "@smarthost/config";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeOut, LayoutAnimationConfig } from "react-native-reanimated";
import type { StatusMeta, StatusTone } from "@smarthost/shared";
import { CircleAlert, CircleCheck, CircleDashed, Clock3, Info, type LucideIcon } from "lucide-react-native";
import { fonts, toneColors, useTheme } from "@/theme";
import { AppText } from "./app-text";
import { ease, ReduceMotion } from "./motion/config";
import { useMotion } from "./motion";

/**
 * Status pill: icon + word on the tone's soft ground — text + colour + icon, never colour alone.
 * When the status changes on screen (e.g. "Chờ thanh toán" → "Đã thanh toán" after a refetch) the old pill fades out
 * while the new one fades in (`duration.fast`). First render does not animate. Reduced motion: instant swap.
 */
const TONE_ICON: Record<StatusTone, LucideIcon> = {
  neutral: CircleDashed,
  info: Info,
  success: CircleCheck,
  warning: Clock3,
  danger: CircleAlert,
};

export function StatusBadge({ meta }: { meta: StatusMeta }) {
  const { colors, radius } = useTheme();
  const { reduced } = useMotion();
  const { fg, bg } = toneColors(meta.tone, colors);
  const Icon = TONE_ICON[meta.tone] ?? CircleDashed;
  const pill = (
    <View style={[styles.badge, { backgroundColor: bg, borderRadius: radius.full }]}>
      <Icon size={14} color={fg} strokeWidth={2.4} />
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
  badge: { flexDirection: "row", alignItems: "center", gap: 5, paddingLeft: 8, paddingRight: 10, paddingVertical: 4, alignSelf: "flex-start" },
});
