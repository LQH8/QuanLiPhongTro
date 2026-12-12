import { StyleSheet, View } from "react-native";
import { useTheme } from "@/theme";

/**
 * Receipt tear line: two punched half-holes at the card edges (screen-ground colour) and a dashed rule between them.
 * Place it as a direct child of a padded Plate (16 pt) — it bleeds to the card edges. Decorative only.
 */
export function ReceiptDivider({ inset = 16 }: { inset?: number }) {
  const { colors } = useTheme();
  return (
    <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[styles.wrap, { marginHorizontal: -inset }]}>
      <View style={[styles.hole, styles.left, { backgroundColor: colors.background, borderColor: colors.border }]} />
      <View style={[styles.dash, { borderColor: colors.rule }]} />
      <View style={[styles.hole, styles.right, { backgroundColor: colors.background, borderColor: colors.border }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { height: 24, flexDirection: "row", alignItems: "center", marginVertical: 4 },
  hole: { width: 24, height: 24, borderRadius: 12, borderWidth: 1 },
  left: { marginLeft: -12 },
  right: { marginRight: -12 },
  dash: { flex: 1, borderTopWidth: 1.5, borderStyle: "dashed", marginHorizontal: 6 },
});
