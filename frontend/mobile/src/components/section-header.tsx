import { Pressable, StyleSheet, View } from "react-native";
import { AppText } from "./app-text";

/** Section heading: short, sentence case, semibold. Optional blue action on the right (≥44 pt hit area). */
export function SectionHeader({ title, actionLabel, onAction }: { title: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <View style={styles.row}>
      <AppText variant="heading" accessibilityRole="header">
        {title}
      </AppText>
      {actionLabel && onAction ? (
        <Pressable accessibilityRole="link" accessibilityLabel={actionLabel} hitSlop={12} onPress={onAction} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
          <AppText variant="caption" tone="link" style={styles.action}>
            {actionLabel}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8, minHeight: 28 },
  action: { fontWeight: "600" },
});
