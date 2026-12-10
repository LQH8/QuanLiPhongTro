import { palette, radius, semanticColors, spacing, typography } from "@smarthost/config";
import type { StatusTone } from "@smarthost/shared";
import { StyleSheet, useColorScheme } from "react-native";
import { fonts } from "./fonts";

export { fonts, fontFiles } from "./fonts";

export type ColorScheme = "light" | "dark";
/**
 * Semantic roles from packages/config design-tokens.ts, plus three plate-world roles derived from the same scales:
 * `rule` (plate outline / table rules), `accentPressed`, `surfacePressed`. Screens and components use ONLY these colors.
 */
export type ThemeColors = { [K in keyof (typeof semanticColors)["light"]]: string } & {
  rule: string;
  accentPressed: string;
  surfacePressed: string;
};

const worldRoles: Record<ColorScheme, { rule: string; accentPressed: string; surfacePressed: string }> = {
  light: { rule: palette.gray[300], accentPressed: palette.royal[700], surfacePressed: palette.gray[100] },
  dark: { rule: palette.gray[700], accentPressed: palette.royal[600], surfacePressed: palette.navy[800] },
};

/**
 * Fixed colors that must not follow light/dark mode, still sourced from design tokens:
 * - qrBackground: QR codes need a white quiet zone to scan in both themes
 * - mediaBackdrop / onMedia: camera viewfinder background and text drawn over the camera feed
 */
export const fixedColors = {
  qrBackground: palette.white,
  qrForeground: palette.gray[900],
  mediaBackdrop: palette.gray[900],
  onMedia: palette.white,
} as const;

/** Financial figures: tabular numbers so amounts line up. */
export const numericStyle = { fontVariant: typography.numeric.fontVariant } as const;

/**
 * Plate geometry of the design-annual world: square printed plates on near-white stock.
 * One hairline border is the only elevation (no shadows) except native sheets/modals.
 */
export const plate = {
  borderWidth: 1,
  radius: radius.md,
  padding: 16,
  hairline: StyleSheet.hairlineWidth,
} as const;

export const theme = { radius, spacing, typography, fonts, fixedColors, plate } as const;

export function getColors(scheme: ColorScheme): ThemeColors {
  return { ...semanticColors[scheme], ...worldRoles[scheme] };
}

export function useTheme() {
  const scheme: ColorScheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = getColors(scheme);
  return { scheme, colors, ...theme };
}

/**
 * Text / ground pair for a status tone (always shown together with a text label).
 * Text uses the *Strong tokens: the base status colours reach only ~3:1 on their soft grounds (WCAG AA needs 4.5:1).
 */
export function toneColors(tone: StatusTone, colors: ThemeColors): { fg: string; bg: string; line: string } {
  switch (tone) {
    case "success":
      return { fg: colors.successStrong, bg: colors.successSoft, line: colors.success };
    case "warning":
      return { fg: colors.warningStrong, bg: colors.warningSoft, line: colors.warning };
    case "danger":
      return { fg: colors.dangerStrong, bg: colors.dangerSoft, line: colors.danger };
    case "info":
      return { fg: colors.infoStrong, bg: colors.infoSoft, line: colors.info };
    default:
      return { fg: colors.textMutedSubtle, bg: colors.surfaceMuted, line: colors.border };
  }
}
