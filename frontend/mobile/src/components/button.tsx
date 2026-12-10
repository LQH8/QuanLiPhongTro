import type { ReactNode } from "react";
import { ActivityIndicator, StyleSheet, Text, View, type PressableProps, type ViewStyle } from "react-native";
import { fonts, useTheme } from "@/theme";
import { PressableScale, type HapticKind } from "./motion";

type Variant = "primary" | "secondary" | "outline" | "ghost" | "danger";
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
 * Rounded buttons: primary = filled blue (actions only), secondary = soft blue, outline = grey border,
 * ghost = blue text, danger = outline in the danger tone. Pressed, disabled and loading are explicit states.
 * Press = scale dip (spring, UI thread). Loading keeps the label in layout (invisible) so the width never jumps.
 */
export function Button({ title, variant = "primary", size = "md", loading, icon, fullWidth, disabled, style, haptic, ...rest }: ButtonProps) {
  const { colors, radius } = useTheme();
  const look: Record<Variant, { bg: string; pressed: string; fg: string; border: string }> = {
    primary: { bg: colors.accent, pressed: colors.accentPressed, fg: colors.accentForeground, border: colors.accent },
    secondary: { bg: colors.infoSoft, pressed: colors.surfacePressed, fg: colors.infoStrong, border: colors.infoSoft },
    outline: { bg: colors.surface, pressed: colors.surfacePressed, fg: colors.text, border: colors.rule },
    ghost: { bg: "transparent", pressed: colors.surfacePressed, fg: colors.accent, border: "transparent" },
    danger: { bg: colors.surface, pressed: colors.dangerSoft, fg: colors.dangerStrong, border: colors.danger },
  };
  const p = look[variant];
  const height = size === "lg" ? 54 : size === "sm" ? 44 : 48;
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
        {
          minHeight: height,
          backgroundColor: pressed && !isDisabled ? p.pressed : p.bg,
          borderColor: p.border,
          borderRadius: radius.md,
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
  text: { fontFamily: fonts.semibold, lineHeight: 22 },
  spinner: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" },
});
