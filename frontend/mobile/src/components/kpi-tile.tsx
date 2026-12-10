import { StyleSheet, View } from "react-native";
import { numericStyle, useTheme } from "@/theme";
import { AppText } from "./app-text";

/** A figure inside a card: small caption, the figure, one caption line. */
export function KpiTile({ label, value, caption }: { label: string; value: string; caption?: string }) {
  return (
    <View style={styles.cell}>
      <AppText variant="label" tone="muted">
        {label}
      </AppText>
      <AppText variant="title" style={numericStyle} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </AppText>
      {caption ? (
        <AppText variant="caption" tone="muted">
          {caption}
        </AppText>
      ) : null}
    </View>
  );
}

/** Row of figure cells separated by vertical rules, inside one plate. */
export function FigureRow({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  const items = Array.isArray(children) ? children : [children];
  return (
    <View style={styles.row}>
      {items.map((child, i) => (
        <View key={i} style={[styles.slot, i > 0 && { borderLeftWidth: 1, borderLeftColor: colors.border }]}>
          {child}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  cell: { gap: 6 },
  row: { flexDirection: "row" },
  slot: { flex: 1, paddingHorizontal: 14, paddingVertical: 2 },
});
