import type { ComponentType } from "react";
import { View, type ViewStyle } from "react-native";
import { useTheme, type ThemeColors } from "@/theme";

/**
 * Icon in a soft rounded tile. One hue per kind of job (same as web):
 * teal = bill / brand, sky = water / notices / bank-verified, coral = electricity / standout, red = repair / overdue,
 * green = money in, amber = deposit / waiting, navy = contract / identity (deep pine), gray = other.
 * `blue` is the v3 name and now renders teal.
 */
export type TileTone = "teal" | "sky" | "coral" | "blue" | "green" | "amber" | "red" | "navy" | "gray";

type IconCmp = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

export function tileColors(tone: TileTone, c: ThemeColors): { bg: string; fg: string; solid: string } {
  switch (tone) {
    case "sky":
      return { bg: c.infoSoft, fg: c.infoStrong, solid: c.info };
    case "coral":
      return { bg: c.coralSoft, fg: c.coralStrong, solid: c.coral };
    case "green":
      return { bg: c.successSoft, fg: c.successStrong, solid: c.success };
    case "amber":
      return { bg: c.warningSoft, fg: c.warningStrong, solid: c.warning };
    case "red":
      return { bg: c.dangerSoft, fg: c.dangerStrong, solid: c.danger };
    case "navy":
      return { bg: c.surfaceMuted, fg: c.primary, solid: c.primary };
    case "gray":
      return { bg: c.surfaceMuted, fg: c.textMutedSubtle, solid: c.textMutedSubtle };
    default:
      return { bg: c.brandSoft, fg: c.brandStrong, solid: c.brand };
  }
}

/** `solid`: filled with the hue, icon in the surface colour — for the colourful shortcut grid. */
export function IconTile({ icon: Icon, tone = "teal", size = 48, style, solid }: { icon: IconCmp; tone?: TileTone; size?: number; style?: ViewStyle; solid?: boolean }) {
  const { colors } = useTheme();
  const soft = tileColors(tone, colors);
  const t = solid ? { bg: soft.solid, fg: colors.surface } : soft;
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[{ width: size, height: size, borderRadius: size * 0.32, backgroundColor: t.bg, alignItems: "center", justifyContent: "center" }, style]}>
      <Icon size={Math.round(size * 0.48)} color={t.fg} strokeWidth={2} />
    </View>
  );
}
