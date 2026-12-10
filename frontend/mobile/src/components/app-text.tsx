import { Text, type TextProps, type TextStyle } from "react-native";
import { fonts, useTheme } from "@/theme";

/**
 * Friendly type system (same as web): Be Vietnam Pro, sentence case, semibold titles, body 16.
 * `label` is a small muted caption — never uppercase or letter-spaced.
 */
export type TextVariant = "display" | "title" | "heading" | "subheading" | "body" | "bodyStrong" | "caption" | "label" | "code";

export const TEXT_VARIANTS: Record<TextVariant, TextStyle> = {
  display: { fontFamily: fonts.bold, fontSize: 32, lineHeight: 40, letterSpacing: -0.3 },
  title: { fontFamily: fonts.semibold, fontSize: 24, lineHeight: 31, letterSpacing: -0.2 },
  heading: { fontFamily: fonts.semibold, fontSize: 18, lineHeight: 25 },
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
  tone?: "default" | "muted" | "primary" | "link" | "success" | "warning" | "danger" | "inverse";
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
    success: colors.successStrong,
    warning: colors.warningStrong,
    danger: colors.dangerStrong,
    inverse: colors.primaryForeground,
  }[tone];
}

export function AppText({ variant = "body", tone = "default", align, style, ...rest }: AppTextProps) {
  const color = useTextToneColor(tone);
  const role = variant === "display" || variant === "title" ? { accessibilityRole: "header" as const } : null;
  return <Text {...role} {...rest} style={[TEXT_VARIANTS[variant], { color, textAlign: align }, style]} />;
}
