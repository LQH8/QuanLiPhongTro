import type { ReactNode } from "react";
import { ActivityIndicator, StyleSheet, Text, View, type PressableProps, type ViewStyle } from "react-native";
import { elevation, fonts, useTheme } from "@/theme";
import { PressableScale, type HapticKind } from "./motion";

type Variant = "primary" | "secondary" | "outline" | "ghost" | "danger" | "coral" | "hero";
type Size = "md" | "lg" | "sm";

export interface ButtonProps extends Omit<PressableProps, "children" | "style"> {
  /** Visible label; also the accessibility label unless one is given. */
  title: string;
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
  fullWidth?: boolean;
  style?: ViewStyle;
  /** Haptic with the press — `medium` for confirm actions (submit, pay). Fires with the action, never delays it. */
  haptic?: HapticKind;
}

/**
 * Big, friendly buttons (44–56 pt): primary = deep teal fill with a tinted shadow, secondary = soft teal,
 * outline = border, ghost = teal text, danger = ruby outline, coral = standout action, hero = white on the teal hero card.
 * Press = scale dip 0.96 (spring, UI thread). Loading keeps the label in layout (invisible) so the width never jumps.
 */
export function Button({ title, variant = "primary", size = "md", loading, icon, fullWidth, disabled, style, haptic, ...rest }: ButtonProps) {
  const { colors } = useTheme();
  const look: Record<Variant, { bg: string; pressed: string; fg: string; border: string; lifted?: boolean }> = {
    primary: { bg: colors.accent, pressed: colors.accentPressed, fg: colors.accentForeground, border: colors.accent, lifted: true },
    secondary: { bg: colors.brandSoft, pressed: colors.surfacePressed, fg: colors.brandStrong, border: colors.brandSoft },
    outline: { bg: colors.surface, pressed: colors.surfacePressed, fg: colors.text, border: colors.rule },
    ghost: { bg: "transparent", pressed: colors.surfacePressed, fg: colors.accent, border: "transparent" },
    danger: { bg: colors.surface, pressed: colors.dangerSoft, fg: colors.dangerStrong, border: colors.danger },
    coral: { bg: colors.coralStrong, pressed: colors.coral, fg: colors.primaryForeground, border: colors.coralStrong, lifted: true },
    hero: { bg: colors.heroButton, pressed: colors.brandSoft, fg: colors.heroButtonForeground, border: colors.heroButton, lifted: true },
  };
  const p = look[variant];
  const height = size === "lg" ? 56 : size === "sm" ? 44 : 48;
  const isDisabled = disabled || loading;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={rest.accessibilityLabel ?? title}
      accessibilityState={{ disabled: !!isDisabled, busy: !!loading }}
      disabled={isDisabled}
      haptic={haptic}
      style={({ pressed }) => [
        styles.base,
        p.lifted && !isDisabled ? elevation(colors, 2) : null,
        {
          minHeight: height,
          backgroundColor: pressed && !isDisabled ? p.pressed : p.bg,
          borderColor: p.border,
          borderRadius: size === "lg" ? 18 : 14,
          // loading stays at full strength (it is progress, not "unavailable"); disabled is dimmed
          opacity: disabled && !loading ? 0.5 : 1,
        },
        fullWidth && styles.full,
        style,
      ]}
      {...rest}>
      <View style={[styles.row, loading && styles.hidden]}>
        {icon}
        <Text style={[styles.text, { color: p.fg, fontSize: size === "lg" ? 17 : 16 }]}>{title}</Text>
      </View>
      {loading ? (
        <View style={styles.spinner} pointerEvents="none">
          <ActivityIndicator color={p.fg} />
        </View>
      ) : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: "center", justifyContent: "center", paddingHorizontal: 20, borderWidth: 1 },
  full: { alignSelf: "stretch" },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  hidden: { opacity: 0 },
  text: { fontFamily: fonts.bold, lineHeight: 22 },
  spinner: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" },
});
