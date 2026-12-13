/**
 * Homi design tokens — the ONLY place brand colors are defined.
 * Web consumes them as CSS variables (generated brand.css), mobile as the RN theme.
 * Brand rules: docs/BRAND_GUIDELINE.md. Do not add brand colors or hard-code hex values elsewhere.
 */

/**
 * Official brand colors (docs/BRAND_GUIDELINE.md §2) — "vibrant craft" palette, v4 (2026-12).
 * Teal is the anchor; the companion hues each carry ONE meaning (see semanticColors + category colors).
 */
export const brand = {
  teal: "#0D9488", // anchor: logo, brand moments, focus, chart "collected"
  tealDeep: "#0F766E", // action fill (white text on #0D9488 is only 3.7:1 — buttons use the deeper teal, 5.5:1)
  mint: "#2DD4BF", // bright accent on dark/hero surfaces
  ink: "#0E2A28", // deep pine: headings, identity text, sidebar
  window: "#FBBF24", // the lit window in the H mark (warm)
  background: "#F4F8F7",
  surface: "#FFFFFF",
  textPrimary: "#10201E",
  textSecondary: "#5B6F6B",
  border: "#DCE7E4",
  success: "#10B981", // emerald: paid, ready, growth
  warning: "#F59E0B", // amber: deposit, waiting for payment
  error: "#E11D48", // ruby: overdue, urgent repair, void / reversal
  info: "#0284C7", // sky: water, bank-verified (SePay), active contract
  coral: "#F97316", // coral: expiring soon, electricity, standout actions
  rose: "#FB7185",
} as const;

/** Tonal scales (hover / active / soft backgrounds / dark mode). */
export const palette = {
  /** deep pine — identity text, sidebar */
  ink: {
    50: "#EEF5F4",
    100: "#D5E6E3",
    200: "#A9CBC6",
    300: "#7FB2AA",
    400: "#4E8D85",
    500: "#2E6A63",
    600: "#1B4D48",
    700: "#133B37",
    800: "#0E2A28", // brand.ink
    900: "#081A19",
  },
  /** teal-tinted neutrals (warm, never flat grey) */
  gray: {
    50: "#F8FBFA",
    100: "#EDF4F2",
    200: "#DCE7E4", // brand.border
    300: "#B9CCC7",
    400: "#8FA6A1",
    500: "#5B6F6B", // brand.textSecondary
    600: "#445753",
    700: "#2C3D3A",
    800: "#10201E", // brand.textPrimary
    900: "#0B1416",
  },
  teal: {
    50: "#F0FDFA",
    100: "#CCFBF1",
    200: "#99F6E4",
    300: "#5EEAD4",
    400: "#2DD4BF", // brand.mint
    500: "#14B8A6",
    600: "#0D9488", // brand.teal
    700: "#0F766E", // brand.tealDeep
    800: "#115E59",
    900: "#134E4A",
  },
  emerald: { 50: "#ECFDF5", 100: "#D1FAE5", 300: "#6EE7B7", 400: "#34D399", 500: "#10B981", 600: "#059669", 700: "#047857" },
  amber: { 50: "#FFFBEB", 100: "#FEF3C7", 300: "#FCD34D", 400: "#FBBF24", 500: "#F59E0B", 600: "#D97706", 700: "#B45309" },
  ruby: { 50: "#FFF1F3", 100: "#FFE4E8", 300: "#FDA4AF", 400: "#FB7185", 500: "#F43F5E", 600: "#E11D48", 700: "#BE123C", 800: "#9F1239" },
  sky: { 50: "#F0F9FF", 100: "#E0F2FE", 300: "#7DD3FC", 400: "#38BDF8", 500: "#0EA5E9", 600: "#0284C7", 700: "#0369A1" },
  coral: { 50: "#FFF7ED", 100: "#FFEDD5", 300: "#FDBA74", 400: "#FB923C", 500: "#F97316", 600: "#EA580C", 700: "#C2410C" },
  white: "#FFFFFF",
  /** @deprecated v3 names kept so older imports compile — navy → ink, royal → sky, green → emerald, red → ruby. */
  get navy() {
    return palette.ink;
  },
  get royal() {
    return palette.sky;
  },
  get green() {
    return palette.emerald;
  },
  get red() {
    return palette.ruby;
  },
} as const;

/**
 * Semantic roles. Components use these — never palette/brand directly.
 * primary = deep pine (identity text, headings, logo strokes); secondary/accent = teal (actions, links, focus, selection);
 * brand = teal anchor (logo window glow, brand moments). Status hues: success emerald, warning amber, danger ruby,
 * info sky. Category hues: electricity = coral, water = info (sky).
 */
export const semanticColors = {
  light: {
    background: brand.background,
    surface: brand.surface,
    surfaceMuted: palette.gray[100],
    border: brand.border,
    text: brand.textPrimary,
    textMuted: brand.textSecondary,
    /** Secondary text on tinted surfaces (background / surfaceMuted) — AA there. */
    textMutedSubtle: "#445753",
    primary: brand.ink,
    primaryForeground: palette.white,
    secondary: brand.tealDeep,
    secondaryForeground: palette.white,
    accent: brand.tealDeep,
    accentForeground: palette.white,
    success: brand.success,
    successSoft: palette.emerald[50],
    /** Status text on *Soft backgrounds (WCAG AA 4.5:1). */
    successStrong: palette.emerald[700],
    warning: brand.warning,
    warningSoft: palette.amber[50],
    warningStrong: palette.amber[700],
    danger: brand.error,
    dangerSoft: palette.ruby[50],
    dangerStrong: palette.ruby[700],
    info: brand.info,
    infoSoft: palette.sky[50],
    infoStrong: palette.sky[700],
    coral: brand.coral,
    coralSoft: palette.coral[50],
    coralStrong: palette.coral[700],
    focusRing: brand.teal,
    brand: brand.teal,
    brandSoft: palette.teal[50],
    brandStrong: palette.teal[700],
    brandForeground: palette.white,
    brandBright: brand.mint,
    window: brand.window,
  },
  dark: {
    background: "#0B1416",
    surface: "#111E21",
    surfaceMuted: "#16282B",
    border: "#22363A",
    text: "#E6F1EF",
    textMuted: "#93A9A6",
    textMutedSubtle: "#A9BDBA",
    primary: "#E6F1EF",
    primaryForeground: "#0B1416",
    secondary: palette.teal[500],
    secondaryForeground: "#04201D",
    accent: palette.teal[400],
    accentForeground: "#04201D",
    success: palette.emerald[400],
    successSoft: "#0E2C22",
    successStrong: palette.emerald[300],
    warning: palette.amber[400],
    warningSoft: "#2E2410",
    warningStrong: palette.amber[300],
    danger: palette.ruby[400],
    dangerSoft: "#35141C",
    dangerStrong: palette.ruby[300],
    info: palette.sky[400],
    infoSoft: "#0C2533",
    infoStrong: palette.sky[300],
    coral: palette.coral[400],
    coralSoft: "#33200F",
    coralStrong: palette.coral[300],
    focusRing: palette.teal[400],
    brand: palette.teal[400],
    brandSoft: "#0F2F2C",
    brandStrong: palette.teal[300],
    brandForeground: "#04201D",
    brandBright: palette.teal[300],
    window: palette.amber[400],
  },
} as const;

export type SemanticColor = keyof (typeof semanticColors)["light"];

/**
 * Web canvas & surface layers (frontend/web: .app-canvas, .surface-glass, .surface-card, .btn-*).
 * canvas*  = the page behind everything: a base tint + three soft light pools (teal top-left, amber top-right,
 *            sky bottom-right; strengths live in globals.css) + a faint floor-plan motif + fine grain.
 * glass    = top bar / mobile tab bar base (used translucent, 72 % light / 78 % dark).
 * edge     = hue of hairline card/button borders (used at 7–10 %), so edges read teal-tinted, never grey.
 * raised   = secondary-button fill (dark mode needs a step above the card).
 * action*  = primary button gradient (top → bottom). Light starts one step below brand.teal because white text on
 *            #0D9488 is only 3.7:1 (top 4.8:1, bottom 5.5:1); dark uses mint → teal.500 with dark text (≥ 6.7:1).
 */
export const surfaces = {
  light: {
    canvas: palette.ink[50],
    canvasTeal: palette.teal[100],
    canvasAmber: "#FEF3C7",
    canvasSky: "#E0F2FE",
    motif: brand.ink,
    grain: brand.ink,
    glass: palette.white,
    card: palette.white,
    edge: "#042F2E",
    raised: palette.white,
    actionTop: "#0D8077",
    actionBottom: palette.teal[700],
    actionHoverTop: palette.teal[700],
    actionHoverBottom: palette.teal[800],
    actionForeground: palette.white,
  },
  dark: {
    canvas: "#081214",
    canvasTeal: palette.teal[600],
    canvasAmber: "#FEF3C7",
    canvasSky: "#0284C7",
    motif: palette.teal[300],
    grain: palette.white,
    glass: "#0C1B1E",
    card: "#0F1F23",
    edge: palette.teal[200],
    raised: "#15282C",
    actionTop: palette.teal[400],
    actionBottom: palette.teal[500],
    actionHoverTop: palette.teal[300],
    actionHoverBottom: palette.teal[400],
    actionForeground: "#04201D",
  },
} as const;

/** 4px spacing scale. */
export const spacing = { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48, 16: 64 } as const;

/** Radius — "design-annual plate" world: square printed plates, 0–2 px. `full` only for seals, avatars and status dots. */
/** Soft, familiar corners: inputs/buttons 8–10, cards 12–16, large tiles 20. */
export const radius = { sm: 8, md: 12, lg: 16, xl: 20, full: 9999 } as const;

/**
 * Typography — Plus Jakarta Sans for display (headings, big figures: bold, confident) + Be Vietnam Pro for text
 * (first-class Vietnamese diacritics). Both ship the Vietnamese subset.
 * Sentence case throughout: no uppercase tracked labels. Body ≥ 15–16 px for older users on phones.
 */
export const typography = {
  fontFamily: "Be Vietnam Pro",
  displayFamily: "Plus Jakarta Sans",
  size: { xs: 12, sm: 14, base: 16, lg: 18, xl: 20, "2xl": 24, "3xl": 32, "4xl": 44, "5xl": 64 },
  lineHeight: { tight: 1.05, snug: 1.3, normal: 1.5, relaxed: 1.65 },
  weight: { regular: "400", medium: "500", semibold: "600", bold: "700" },
  /** titles: semibold, normal tracking */
  display: { weight: "800", letterSpacing: "-0.02em" },
  /** small captions: sentence case, never below 13 px */
  label: { size: 13, letterSpacing: "0", transform: "none" },
  /** Financial figures use tabular numbers so columns align. */
  numeric: { fontVariant: "tabular-nums" },
} as const;
