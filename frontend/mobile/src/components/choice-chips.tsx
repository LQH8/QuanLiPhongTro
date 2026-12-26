import { Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "@/theme";
import { AppText } from "./app-text";

/** Pick one of a few (room, contract). 44 pt targets, wraps to more rows. */
export function ChoiceChips({ label, items, value, onChange }: { label: string; items: { id: string; label: string }[]; value: string; onChange: (id: string) => void }) {
  const { colors, radius } = useTheme();
  return (
    <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {items.map((it) => {
        const selected = it.id === value;
        return (
          <Pressable
            key={it.id}
            accessibilityRole="radio"
            accessibilityLabel={it.label}
            accessibilityState={{ selected, checked: selected }}
            onPress={() => onChange(it.id)}
            style={({ pressed }) => [
              styles.chip,
              {
                borderRadius: radius.full,
                borderColor: selected ? colors.accent : colors.border,
                backgroundColor: selected ? colors.accent : pressed ? colors.surfacePressed : colors.surface,
              },
            ]}>
            <AppText variant={selected ? "bodyStrong" : "body"} style={{ color: selected ? colors.accentForeground : colors.text }}>
              {it.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 16, minHeight: 44, justifyContent: "center", borderWidth: 1 },
});
