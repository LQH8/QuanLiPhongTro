import { useState } from "react";
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from "react-native";
import { Eye, EyeOff } from "lucide-react-native";
import { fonts, useTheme } from "@/theme";
import { AppText } from "./app-text";

export interface TextFieldProps extends TextInputProps {
  label: string;
  error?: string | undefined;
  hint?: string;
  secureToggle?: boolean;
}

/** Field: short label, rounded box that turns blue on focus and red on error; error read out politely. */
export function TextField({ label, error, hint, secureToggle, secureTextEntry, multiline, style, ...rest }: TextFieldProps) {
  const { colors, radius } = useTheme();
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(true);
  const borderColor = error ? colors.danger : focused ? colors.focusRing : colors.rule;
  return (
    <View style={styles.wrap}>
      <AppText variant="label" tone="muted">
        {label}
      </AppText>
      <View style={[styles.box, { borderColor, borderWidth: focused || error ? 1.5 : 1, borderRadius: radius.md, backgroundColor: colors.surface }, multiline && styles.multi]}>
        <TextInput
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          placeholderTextColor={colors.textMutedSubtle}
          selectionColor={colors.accent}
          cursorColor={colors.accent}
          secureTextEntry={secureToggle ? hidden : secureTextEntry}
          multiline={multiline}
          onFocus={(e) => {
            setFocused(true);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            rest.onBlur?.(e);
          }}
          style={[styles.input, { color: colors.text, fontFamily: fonts.regular }, multiline && styles.multiInput, style]}
          {...rest}
        />
        {secureToggle ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hidden ? "Hiện mật khẩu" : "Ẩn mật khẩu"}
            hitSlop={12}
            onPress={() => setHidden((v) => !v)}
            style={({ pressed }) => [styles.eye, { opacity: pressed ? 0.6 : 1 }]}>
            {hidden ? <Eye size={20} strokeWidth={1.75} color={colors.textMutedSubtle} /> : <EyeOff size={20} strokeWidth={1.75} color={colors.textMutedSubtle} />}
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <AppText variant="caption" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" tone="muted">
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  box: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, minHeight: 50 },
  multi: { alignItems: "flex-start", paddingVertical: 10 },
  input: { flex: 1, fontSize: 16, paddingVertical: 12 },
  multiInput: { minHeight: 104, textAlignVertical: "top", paddingVertical: 0 },
  eye: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginRight: -10 },
});
