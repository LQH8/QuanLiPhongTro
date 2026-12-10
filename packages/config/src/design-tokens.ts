/**
 * Homi design tokens — the ONLY place brand colors are defined.
 * Web consumes them as CSS variables (generated brand.css), mobile as the RN theme.
 * Brand rules: docs/BRAND_GUIDELINE.md. Do not add brand colors or hard-code hex values elsewhere.
 */

/** Official brand colors (docs/BRAND_GUIDELINE.md §2). */
export const brand = {
  navy: "#142B4A", // primary identity color
  blue: "#2563EB", // actions & accents only
  teal: "#0D9488", // Homi identity: logo window, brand highlights, positive thresholds
  background: "#F5F7FA",
  surface: "#FFFFFF",
  textPrimary: "#1E293B",
  textSecondary: "#64748B",
  border: "#E2E8F0",
  success: "#16A34A",
  warning: "#D97706",
  error: "#DC2626",
  info: "#2563EB",
} as const;

/** Tonal scales derived from the brand colors (for hover/active/soft backgrounds). */
export const palette = {
  navy: {
    50: "#EEF2F7",
    100: "#D6DFEA",
    200: "#ADBED3",
    300: "#7C95B3",
    400: "#4D6C91",
    500: "#2D4C72",
    600: "#1E3A5F",
    700: "#142B4A", // brand.navy
    800: "#0F223B",
    900: "#0A182B",
  },
  /** Primary action blue. Kept under the key `royal` for backward compatibility. */
  royal: {
    50: "#EFF6FF",
    100: "#DBEAFE",
    200: "#BFDBFE",
    300: "#93C5FD",
    400: "#60A5FA",
    500: "#3B82F6",
    600: "#2563EB", // brand.blue
    700: "#1D4ED8",
    800: "#1E40AF",
    900: "#1E3A8A",
  },
  gray: {
    50: "#F8FAFC",
    100: "#F1F5F9",
    200: "#E2E8F0", // brand.border
    300: "#CBD5E1",
    400: "#94A3B8",
    500: "#64748B", // brand.textSecondary
    600: "#475569",
    700: "#334155",
    800: "#1E293B", // brand.textPrimary
    900: "#0F172A",
  },
  /** Homi identity teal (logo "window", brand moments). */
  teal: {
    50: "#F0FDFA",
    100: "#CCFBF1",
    200: "#99F6E4",
    300: "#5EEAD4",
    400: "#2DD4BF",
    500: "#14B8A6",
    600: "#0D9488", // brand.teal
    700: "#0F766E",
    800: "#115E59",
    900: "#134E4A",
  },
  green: { 50: "#F0FDF4", 100: "#DCFCE7", 500: "#22C55E", 600: "#16A34A", 700: "#15803D" },
  amber: { 50: "#FFFBEB", 100: "#FEF3C7", 500: "#F59E0B", 600: "#D97706", 700: "#B45309" },
  red: { 50: "#FEF2F2", 100: "#FEE2E2", 500: "#DC2626", 600: "#B91C1C", 700: "#991B1B" },
  white: "#FFFFFF",
} as const;

/**
 * Semantic roles. Components use these — never palette/brand directly.
 * `primary` = navy (identity: sidebar, headings, brand marks); `secondary`/`accent` = blue (actions, links, focus).
 */
export const semanticColors = {
  light: {
    background: brand.background,
    surface: brand.surface,
    surfaceMuted: palette.gray[100],
    border: brand.border,
    text: brand.textPrimary,
    textMuted: brand.textSecondary,
    /** Secondary text on grey surfaces (background / surfaceMuted): #64748B reaches only 4.3–4.4:1 there. 7.5:1. */
    textMutedSubtle: palette.gray[600],
    primary: brand.navy,
    primaryForeground: palette.white,
    secondary: brand.blue,
    secondaryForeground: palette.white,
    accent: brand.blue,
    accentForeground: palette.white,
    success: brand.success,
    successSoft: palette.green[50],
    /** Status text on *Soft backgrounds — the base status colors reach only ~3:1 there (WCAG AA needs 4.5:1). */
    successStrong: palette.green[700],
    warning: brand.warning,
    warningSoft: palette.amber[50],
    warningStrong: palette.amber[700],
    danger: brand.error,
    dangerSoft: palette.red[50],
    dangerStrong: palette.red[600],
    info: brand.info,
    infoSoft: palette.royal[50],
    infoStrong: palette.royal[700],
    focusRing: brand.blue,
    /** Homi identity teal: logo window, brand highlights, "good" thresholds. Text on brandSoft uses brandStrong (AA). */
    brand: brand.teal,
    brandSoft: palette.teal[50],
    brandStrong: palette.teal[700],
    brandForeground: palette.white,
  },
  dark: {
    background: palette.gray[900],
    surface: "#16213A",
    surfaceMuted: palette.navy[800],
    border: palette.gray[700],
    text: palette.gray[100],
    textMuted: palette.gray[400],
    textMutedSubtle: palette.gray[400],
    primary: palette.navy[100],
    primaryForeground: palette.navy[900],
    secondary: palette.royal[500],
    secondaryForeground: palette.white,
    accent: palette.royal[400],
    accentForeground: palette.navy[900],
    success: "#4ADE80",
    successSoft: "#0F2E1C",
    successStrong: "#4ADE80",
    warning: "#FBBF24",
    warningSoft: "#33260A",
    warningStrong: "#FBBF24",
    danger: "#F87171",
    dangerSoft: "#3A1212",
    dangerStrong: "#F87171",
    info: palette.royal[400],
    infoSoft: "#14264A",
    infoStrong: palette.royal[400],
    focusRing: palette.royal[400],
    brand: palette.teal[400],
    brandSoft: "#0B2E2B",
    brandStrong: palette.teal[300],
    brandForeground: palette.navy[900],
  },
} as const;

export type SemanticColor = keyof (typeof semanticColors)["light"];

/** 4px spacing scale. */
export const spacing = { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48, 16: 64 } as const;

/** Radius — "design-annual plate" world: square printed plates, 0–2 px. `full` only for seals, avatars and status dots. */
/** Soft, familiar corners: inputs/buttons 8–10, cards 12–16, large tiles 20. */
export const radius = { sm: 8, md: 12, lg: 16, xl: 20, full: 9999 } as const;

/**
 * Typography — Be Vietnam Pro everywhere (first-class Vietnamese diacritics; brand guideline: "Inter or equivalent").
 * Sentence case throughout: no uppercase tracked labels. Body ≥ 15–16 px for older users on phones.
 */
export const typography = {
  fontFamily: "Be Vietnam Pro",
  size: { xs: 12, sm: 14, base: 16, lg: 18, xl: 20, "2xl": 24, "3xl": 32, "4xl": 44, "5xl": 64 },
  lineHeight: { tight: 1.05, snug: 1.3, normal: 1.5, relaxed: 1.65 },
  weight: { regular: "400", medium: "500", semibold: "600", bold: "700" },
  /** titles: semibold, normal tracking */
  display: { weight: "600", letterSpacing: "-0.01em" },
  /** small captions: sentence case, never below 13 px */
  label: { size: 13, letterSpacing: "0", transform: "none" },
  /** Financial figures use tabular numbers so columns align. */
  numeric: { fontVariant: "tabular-nums" },
} as const;
