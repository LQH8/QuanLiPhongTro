import { brand, palette, radius, semanticColors, spacing, typography } from "@smarthost/config";
import type { StatusTone } from "@smarthost/shared";
import { Platform, StyleSheet, useColorScheme } from "react-native";
import { fonts } from "./fonts";

export { fonts, fontFiles } from "./fonts";

export type ColorScheme = "light" | "dark";
/**
 * Semantic roles from packages/config design-tokens.ts, plus app-world roles derived from the same scales:
 * `rule` (outlines / table rules), `accentPressed`, `surfacePressed`, the hero surface (teal card with the roof/window
 * pattern), `shadow` (tinted, never black) and the 5 confetti hues. Screens and components use ONLY these colors.
 */
type WorldRoles = {
  rule: string;
  accentPressed: string;
  surfacePressed: string;
  /** hero card ground (solid deep teal — no gradient dependency on mobile) */
  hero: string;
  /** hero pattern strokes (roofs + windows), drawn at low opacity */
  heroPattern: string;
  heroForeground: string;
  /** secondary text on the hero (AA on `hero`) */
  heroMuted: string;
  /** big buttons on the hero: white fill, deep teal label */
  heroButton: string;
  heroButtonForeground: string;
  /** splash / onboarding ground */
  splash: string;
  shadow: string;
  /** floating scan button */
  scanFab: string;
  scanFabForeground: string;
  /** scrim behind sheets / camera overlay corners */
  scrim: string;
  confetti1: string;
  confetti2: string;
  confetti3: string;
  confetti4: string;
  confetti5: string;
};
export type ThemeColors = { [K in keyof (typeof semanticColors)["light"]]: string } & WorldRoles;

const confetti = {
  confetti1: palette.teal[400],
  confetti2: palette.coral[500],
  confetti3: palette.amber[400],
  confetti4: palette.sky[400],
  confetti5: palette.emerald[400],
} as const;

const worldRoles: Record<ColorScheme, WorldRoles> = {
  light: {
    rule: palette.gray[300],
    accentPressed: palette.teal[800],
    surfacePressed: palette.gray[100],
    hero: palette.teal[700],
    heroPattern: palette.teal[300],
    heroForeground: palette.white,
    heroMuted: palette.teal[100],
    heroButton: palette.white,
    heroButtonForeground: palette.teal[800],
    splash: palette.ink[800],
    shadow: palette.ink[800],
    scanFab: palette.teal[700],
    scanFabForeground: palette.white,
    scrim: "rgba(6, 30, 28, 0.55)",
    ...confetti,
  },
  dark: {
    rule: palette.gray[700],
    accentPressed: palette.teal[600],
    surfacePressed: "#16282B",
    hero: palette.teal[800],
    heroPattern: palette.teal[400],
    heroForeground: palette.white,
    heroMuted: palette.teal[100],
    heroButton: palette.teal[300],
    heroButtonForeground: "#04201D",
    splash: palette.ink[900],
    shadow: "#000000",
    scanFab: palette.teal[500],
    scanFabForeground: "#04201D",
    scrim: "rgba(0, 0, 0, 0.6)",
    ...confetti,
  },
};

/**
 * Fixed colors that must not follow light/dark mode, still sourced from design tokens:
 * - qrBackground: QR codes need a white quiet zone to scan in both themes
 * - mediaBackdrop / onMedia: camera viewfinder background and text drawn over the camera feed
 */
export const fixedColors = {
  qrBackground: palette.white,
  qrForeground: brand.qrInk, // pure black on white, same as the web VietQR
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

/** Soft, tinted elevation (shadow colour = deep pine, never pure black in light mode). */
export function elevation(colors: ThemeColors, level: 1 | 2 | 3 = 1) {
  const map = { 1: [0.06, 10, 2, 1], 2: [0.1, 18, 6, 4], 3: [0.18, 24, 10, 8] } as const;
  const [opacity, r, y, android] = map[level];
  return Platform.OS === "android"
    ? { elevation: android, shadowColor: colors.shadow }
    : { shadowColor: colors.shadow, shadowOpacity: opacity, shadowRadius: r, shadowOffset: { width: 0, height: y } };
}

/** Category hues (one meaning each, same as web): electricity coral, water sky. */
export const UTILITY_TONE = { electricity: "coral", water: "sky" } as const;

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
