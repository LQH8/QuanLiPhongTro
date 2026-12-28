import { FlaskConical } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import { isDemoMode } from "@/lib/env";
import { useTheme } from "@/theme";
import { AppText } from "./app-text";

/** Compact "Dữ liệu mẫu" pill, on every screen when EXPO_PUBLIC_DATA_MODE=demo — sample data is never presented as real. */
export function DemoBanner() {
  const { colors, radius } = useTheme();
  if (!isDemoMode) return null;
  return (
    <View
      accessibilityRole="text"
      accessibilityLabel="Chế độ demo, dữ liệu mẫu, không phải dữ liệu thật"
      style={[styles.banner, { backgroundColor: colors.warningSoft, borderColor: colors.warning, borderRadius: radius.full }]}>
      <FlaskConical size={14} strokeWidth={2.2} color={colors.warningStrong} />
      <AppText variant="label" tone="warning" style={styles.text} numberOfLines={1}>
        Dữ liệu mẫu · không lưu thay đổi
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 6, paddingHorizontal: 12, paddingVertical: 5, borderWidth: 1 },
  text: { fontSize: 13, lineHeight: 18 },
});
