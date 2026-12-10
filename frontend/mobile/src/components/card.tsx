import type { ReactNode } from "react";
import { Platform, Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import { useTheme } from "@/theme";

export interface PlateProps {
  children: ReactNode;
  style?: ViewStyle;
  onPress?: () => void;
  accessibilityLabel?: string;
  /** @deprecated accepted for compatibility, ignored (no corner marks in the friendly system) */
  marks?: boolean;
  /** Remove inner padding (edge-to-edge rows). */
  flush?: boolean;
}

/** Card: white, softly rounded, a faint border and a gentle shadow. */
export function Plate({ children, style, onPress, accessibilityLabel, flush }: PlateProps) {
  const { colors, radius, scheme } = useTheme();
  const base = [
    styles.plate,
    { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.lg },
    scheme === "light"
      ? Platform.OS === "android"
        ? { elevation: 1 }
        : { shadowColor: colors.primary, shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } }
      : null,
    flush ? styles.flush : null,
    style,
  ];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [base, pressed && { backgroundColor: colors.surfacePressed }]}>
      {children}
    </Pressable>
  );
}

/** Kept for existing screens: a Card is a Plate. */
export const Card = Plate;

const styles = StyleSheet.create({
  plate: { padding: 16, gap: 12, borderWidth: 1 },
  flush: { padding: 0, gap: 0, overflow: "hidden" },
});
