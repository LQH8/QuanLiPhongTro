import type { ReactNode } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import { CircleCheck } from "lucide-react-native";
import { fonts, useTheme } from "@/theme";
import { AppText } from "./app-text";
import { Shine } from "./motion/shine";

/**
 * Verified badge — a small "✓" pill for facts the SYSTEM verified itself (payment matched by the bank webhook,
 * active signed contract). Never for anything a person typed in.
 * `Seal` keeps its old props so existing screens compile: `ring` + `center` become the pill text.
 */
export interface SealProps {
  ring: string;
  center?: string;
  size?: number;
  tone?: "success" | "info" | "primary";
  animate?: boolean;
  accessibilityLabel: string;
  style?: ViewStyle;
}

function sentence(text: string) {
  const lower = text.toLocaleLowerCase("vi-VN");
  return lower.charAt(0).toLocaleUpperCase("vi-VN") + lower.slice(1);
}

/** `shine`: a light band sweeps across now and then — for facts the bank/system verified (default on). */
export function VerifiedBadge({
  text,
  tone = "success",
  accessibilityLabel,
  style,
  shine = true,
}: {
  text: string;
  tone?: SealProps["tone"];
  accessibilityLabel?: string;
  style?: ViewStyle;
  shine?: boolean;
}) {
  const { colors, radius } = useTheme();
  const fg = tone === "success" ? colors.successStrong : tone === "info" ? colors.infoStrong : colors.primary;
  const bg = tone === "success" ? colors.successSoft : tone === "info" ? colors.infoSoft : colors.surfaceMuted;
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel ?? text}
      style={[styles.badge, { backgroundColor: bg, borderRadius: radius.full }, style]}>
      {shine ? <Shine color={colors.surface} /> : null}
      <CircleCheck size={16} color={fg} strokeWidth={2.2} />
      <AppText variant="caption" style={{ color: fg, fontFamily: fonts.semibold }}>
        {text}
      </AppText>
    </View>
  );
}

/** @deprecated use VerifiedBadge */
export function Seal({ ring, center, tone = "success", accessibilityLabel, style }: SealProps) {
  return <VerifiedBadge text={`${sentence(ring)}${center ? ` ${center}` : ""}`} tone={tone} accessibilityLabel={accessibilityLabel} style={style} />;
}

/** @deprecated kept for existing screens: now just places the badge in normal flow. */
export function SealSlot({ children }: { children: ReactNode; size?: number }) {
  return <View style={styles.slot}>{children}</View>;
}

const styles = StyleSheet.create({
  badge: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 5, alignSelf: "flex-start", overflow: "hidden" },
  slot: { alignSelf: "flex-start" },
});
