import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { G, Path, Rect } from "react-native-svg";
import { elevation, useTheme } from "@/theme";

/**
 * Faint architectural pattern for the hero: a row of roofs with lit windows along the bottom-right edge.
 * Decorative only (hidden from screen readers), drawn at low opacity in a theme token.
 */
export function HeroPattern({ color, window }: { color: string; window: string }) {
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox="0 0 360 200" preserveAspectRatio="xMaxYMax slice">
        <G fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" opacity={0.22}>
          {/* houses */}
          <Path d="M196 200 V150 l26-22 26 22 V200" />
          <Path d="M248 200 V128 l34-28 34 28 V200" />
          <Path d="M316 200 V160 l22-18 22 18 V200" />
          {/* roof lines echoing the H mark */}
          <Path d="M150 88 l40-32 40 32" opacity={0.6} />
          <Path d="M266 54 l30-24 30 24" opacity={0.5} />
        </G>
        <G fill={window} opacity={0.35}>
          <Rect x={213} y={160} width={18} height={10} rx={3} />
          <Rect x={270} y={140} width={24} height={11} rx={3} />
          <Rect x={327} y={172} width={14} height={8} rx={2.5} />
        </G>
        <G fill={color} opacity={0.12}>
          <Rect x={270} y={160} width={24} height={11} rx={3} />
          <Rect x={213} y={178} width={18} height={10} rx={3} />
        </G>
      </Svg>
    </View>
  );
}

/** Teal hero card (deep teal ground + roof/window pattern, 28 pt corners). Use once per screen, for the key figure. */
export function HeroCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.hero }, elevation(colors, 3), style]}>
      <View style={[StyleSheet.absoluteFill, styles.clip]}>
        <HeroPattern color={colors.heroPattern} window={colors.window} />
      </View>
      {children}
    </View>
  );
}

/** Small translucent chip on the hero (e.g. "Phòng A101"). */
export function HeroChip({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return <View style={[styles.chip, { borderColor: colors.heroMuted }]}>{children}</View>;
}

const styles = StyleSheet.create({
  card: { borderRadius: 28, padding: 20, gap: 10 },
  clip: { borderRadius: 28, overflow: "hidden" },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1, opacity: 0.95 },
});
