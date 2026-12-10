import { duration } from "@smarthost/config";
import { formatVND } from "@smarthost/shared";
import { useEffect } from "react";
import { StyleSheet, TextInput, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import Animated, { useAnimatedProps, useSharedValue, withTiming } from "react-native-reanimated";
import { numericStyle } from "@/theme";
import { TEXT_VARIANTS, useTextToneColor, type TextTone, type TextVariant } from "../app-text";
import { timing } from "./config";
import { useMotion } from "./motion-preference";

const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);

/** Pieces of the platform's own formatVND output, so the in-between frames look like the final string. */
function vndParts() {
  const zero = formatVND(0);
  const at = zero.indexOf("0");
  const prefix = zero.slice(0, at);
  const suffix = zero.slice(at + 1);
  const thousand = formatVND(1000);
  const sep = thousand.charAt(prefix.length + 1);
  return { prefix, suffix, sep: /\d/.test(sep) ? "" : sep };
}

function groupDigits(value: number, sep: string): string {
  "worklet";
  const negative = value < 0;
  let digits = String(Math.abs(Math.round(value)));
  let out = "";
  while (digits.length > 3) {
    out = sep + digits.slice(digits.length - 3) + out;
    digits = digits.slice(0, digits.length - 3);
  }
  return (negative ? "-" : "") + digits + out;
}

const VND_PARTS = vndParts();

export interface AnimatedNumberProps {
  /** Amount in whole VND. */
  value: number;
  variant?: TextVariant;
  tone?: TextTone;
  style?: StyleProp<TextStyle>;
  containerStyle?: StyleProp<ViewStyle>;
}

/**
 * Money that counts up (first load: from 0; later: from the previous value) in `duration.count`, on the UI thread
 * (a read-only TextInput's `text` prop is driven by Reanimated — no per-frame React render). Tabular numbers keep the
 * width steady. The last frame is exactly `formatVND(value)`, and screen readers only ever get the final value.
 * Reduced motion: the final value, no count.
 */
export function AnimatedNumber({ value, variant = "display", tone = "default", style, containerStyle }: AnimatedNumberProps) {
  const { reduced } = useMotion();
  const color = useTextToneColor(tone);

  const finalText = formatVND(value);

  const from = useSharedValue(reduced ? value : 0);
  const to = useSharedValue(value);
  const progress = useSharedValue(reduced ? 1 : 0);
  const exact = useSharedValue(finalText);

  useEffect(() => {
    exact.set(finalText);
    if (reduced) {
      from.set(value);
      to.set(value);
      progress.set(1);
      return;
    }
    // start from what is on screen now (0 on first load)
    const p = progress.get();
    const shown = from.get() + (to.get() - from.get()) * p;
    from.set(shown);
    to.set(value);
    progress.set(0);
    progress.set(withTiming(1, timing(duration.count, "standard")));
  }, [value, finalText, reduced, exact, from, to, progress]);

  const { prefix, suffix, sep } = VND_PARTS;
  const animatedProps = useAnimatedProps(() => {
    const p = progress.get();
    if (p >= 1) return { text: exact.get(), defaultValue: exact.get() };
    const current = from.get() + (to.get() - from.get()) * p;
    const text = prefix + groupDigits(current, sep) + suffix;
    return { text, defaultValue: text };
  });

  return (
    <View accessible accessibilityRole="text" accessibilityLabel={finalText} style={containerStyle}>
      <AnimatedTextInput
        editable={false}
        // the value on the very first frame, before the UI thread takes over
        defaultValue={reduced ? finalText : prefix + "0" + suffix}
        animatedProps={animatedProps}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        pointerEvents="none"
        underlineColorAndroid="transparent"
        style={[TEXT_VARIANTS[variant], numericStyle, styles.input, { color }, style]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  input: { padding: 0, margin: 0, borderWidth: 0 },
});
