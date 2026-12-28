import type { ReactNode } from "react";
import { Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import { elevation, useTheme } from "@/theme";
import { tileColors, type TileTone } from "./icon-tile";

export interface PlateProps {
  children: ReactNode;
  style?: ViewStyle;
  onPress?: () => void;
  accessibilityLabel?: string;
  /** @deprecated accepted for compatibility, ignored (no corner marks in the friendly system) */
  marks?: boolean;
  /** Remove inner padding (edge-to-edge rows). */
  flush?: boolean;
  /** Thin coloured bar on the top edge — the card's category at a glance (never the only signal). */
  accent?: TileTone;
}

/** Card: white, 20 pt corners, a faint border and a soft pine-tinted shadow (never flat grey, never black). */
export function Plate({ children, style, onPress, accessibilityLabel, flush, accent }: PlateProps) {
  const { colors, radius, scheme } = useTheme();
  const base = [
    styles.plate,
    { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.xl },
    scheme === "light" ? elevation(colors, 1) : null,
    flush ? styles.flush : null,
    accent ? styles.clip : null,
    style,
  ];
  const bar = accent ? <View style={[styles.bar, { backgroundColor: tileColors(accent, colors).solid }]} /> : null;
  if (!onPress)
    return (
      <View style={base}>
        {bar}
        {children}
      </View>
    );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [base, pressed && { backgroundColor: colors.surfacePressed }]}>
      {bar}
      {children}
    </Pressable>
  );
}

/** Kept for existing screens: a Card is a Plate. */
export const Card = Plate;

const styles = StyleSheet.create({
  plate: { padding: 16, gap: 12, borderWidth: 1 },
  flush: { padding: 0, gap: 0, overflow: "hidden" },
  clip: { overflow: "hidden" },
  bar: { position: "absolute", top: 0, left: 0, right: 0, height: 4 },
});
