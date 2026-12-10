import type { ComponentType } from "react";
import { View, type ViewStyle } from "react-native";
import { useTheme, type ThemeColors } from "@/theme";

/** Icon in a soft rounded tile. One colour per kind of job: money = green, bill = blue, repair = red, utility = amber, contract = navy. */
export type TileTone = "blue" | "green" | "amber" | "red" | "navy" | "gray";

type IconCmp = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

function toneOf(tone: TileTone, c: ThemeColors) {
  switch (tone) {
    case "green":
      return { bg: c.successSoft, fg: c.successStrong };
    case "amber":
      return { bg: c.warningSoft, fg: c.warningStrong };
    case "red":
      return { bg: c.dangerSoft, fg: c.dangerStrong };
    case "navy":
      return { bg: c.surfaceMuted, fg: c.primary };
    case "gray":
      return { bg: c.surfaceMuted, fg: c.textMutedSubtle };
    default:
      return { bg: c.infoSoft, fg: c.infoStrong };
  }
}

export function IconTile({ icon: Icon, tone = "blue", size = 48, style }: { icon: IconCmp; tone?: TileTone; size?: number; style?: ViewStyle }) {
  const { colors } = useTheme();
  const t = toneOf(tone, colors);
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[{ width: size, height: size, borderRadius: size * 0.32, backgroundColor: t.bg, alignItems: "center", justifyContent: "center" }, style]}>
      <Icon size={Math.round(size * 0.48)} color={t.fg} strokeWidth={2} />
    </View>
  );
}
