import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useTheme } from "@/theme";
import { AppText } from "./app-text";

/** Key/value row inside a card: muted label left, strong value right. Rows after the first get a 1 px rule. */
export function InfoRow({ label, value, children, divider, selectable }: { label: string; value?: string; children?: ReactNode; divider?: boolean; selectable?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.row, divider && { borderTopWidth: 1, borderTopColor: colors.border }]}>
      <AppText variant="body" tone="muted" style={styles.label}>
        {label}
      </AppText>
      {children ?? (
        <AppText variant="bodyStrong" selectable={selectable} style={styles.value}>
          {value}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12, minHeight: 52, paddingVertical: 12 },
  label: { flexShrink: 0, maxWidth: "50%" },
  value: { flexShrink: 1, textAlign: "right" },
});
