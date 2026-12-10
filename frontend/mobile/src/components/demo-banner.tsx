import { StyleSheet, View } from "react-native";
import { isDemoMode } from "@/lib/env";
import { useTheme } from "@/theme";
import { AppText } from "./app-text";

/** Shown on every screen when EXPO_PUBLIC_DATA_MODE=demo — sample data is never presented as real. */
export function DemoBanner() {
  const { colors, radius } = useTheme();
  if (!isDemoMode) return null;
  return (
    <View
      accessibilityRole="text"
      accessibilityLabel="Chế độ demo, dữ liệu mẫu, không phải dữ liệu thật"
      style={[styles.banner, { backgroundColor: colors.warningSoft, borderColor: colors.warning, borderRadius: radius.sm }]}>
      <AppText variant="label" tone="warning">
        Dữ liệu mẫu
      </AppText>
      <AppText variant="caption" tone="warning" style={styles.text}>
        Bản demo — không phải dữ liệu thật, không lưu thay đổi.
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1 },
  text: { flex: 1, minWidth: 180 },
});
