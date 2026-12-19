import { Text, type TextProps, type TextStyle } from "react-native";
import { fonts, useTheme } from "@/theme";

/**
 * Friendly type system (same as web): Be Vietnam Pro, sentence case, extra-bold display, bold titles, body 16.
 * `label` is a small muted caption — never uppercase or letter-spaced.
 */
export type TextVariant = "display" | "title" | "heading" | "subheading" | "body" | "bodyStrong" | "caption" | "label" | "code";

export const TEXT_VARIANTS: Record<TextVariant, TextStyle> = {
  display: { fontFamily: fonts.display, fontSize: 34, lineHeight: 42, letterSpacing: -0.6 },
  title: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 31, letterSpacing: -0.3 },
  heading: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 25, letterSpacing: -0.1 },
  subheading: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22 },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 24 },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 24 },
  caption: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  label: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20 },
  /** payment codes, invoice numbers */
  code: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, letterSpacing: 0.3 },
};

export interface AppTextProps extends TextProps {
  variant?: TextVariant;
  /** `link` = blue, only for tappable text. */
  tone?: "default" | "muted" | "primary" | "link" | "brand" | "success" | "warning" | "danger" | "info" | "coral" | "inverse" | "hero" | "heroMuted";
  align?: TextStyle["textAlign"];
}

export type TextTone = NonNullable<AppTextProps["tone"]>;

/** Colour for a text tone (the mapping AppText uses). */
export function useTextToneColor(tone: TextTone = "default"): string {
  const { colors } = useTheme();
  return {
    default: colors.text,
    // secondary text sits on both the grey ground and white plates: the subtle token passes AA on both
    muted: colors.textMutedSubtle,
    primary: colors.primary,
    link: colors.accent,
    brand: colors.brandStrong,
    success: colors.successStrong,
    warning: colors.warningStrong,
    danger: colors.dangerStrong,
    info: colors.infoStrong,
    coral: colors.coralStrong,
    inverse: colors.primaryForeground,
    hero: colors.heroForeground,
    heroMuted: colors.heroMuted,
  }[tone];
}

export function AppText({ variant = "body", tone = "default", align, style, ...rest }: AppTextProps) {
  const color = useTextToneColor(tone);
  const role = variant === "display" || variant === "title" ? { accessibilityRole: "header" as const } : null;
  return <Text {...role} {...rest} style={[TEXT_VARIANTS[variant], { color, textAlign: align }, style]} />;
}
