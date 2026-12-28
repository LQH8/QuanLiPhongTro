import { Minus, Plus } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import { addDays, formatDate } from "@smarthost/shared";
import { useTheme } from "@/theme";
import { AppText } from "./app-text";
import { ChoiceChips } from "./choice-chips";
import { PressableScale } from "./motion";

/** Picks a day without typing: common dates as chips, then one day back or forward. `value` = YYYY-MM-DD. */
export function DateStepper({
  label,
  value,
  min,
  presets,
  onChange,
}: {
  label: string;
  value: string;
  min: string;
  presets: { label: string; date: string }[];
  onChange: (date: string) => void;
}) {
  const { colors, radius } = useTheme();
  const step = (days: number, text: string, Icon: typeof Plus) => {
    const next = addDays(value, days);
    const off = next < min;
    return (
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={text}
        accessibilityState={{ disabled: off }}
        disabled={off}
        onPress={() => onChange(next)}
        style={[styles.step, { backgroundColor: colors.brandSoft, borderRadius: radius.md, opacity: off ? 0.4 : 1 }]}>
        <Icon size={22} strokeWidth={2.2} color={colors.brandStrong} />
      </PressableScale>
    );
  };
  return (
    <View style={styles.wrap}>
      <AppText variant="label" tone="muted">
        {label}
      </AppText>
      <View style={[styles.box, { borderColor: colors.rule, borderRadius: radius.md, backgroundColor: colors.surface }]}>
        {step(-1, "Lùi một ngày", Minus)}
        <AppText variant="title" align="center" style={styles.date} accessibilityLiveRegion="polite">
          {formatDate(value)}
        </AppText>
        {step(1, "Thêm một ngày", Plus)}
      </View>
      <ChoiceChips label="Chọn nhanh" value={value} onChange={onChange} items={presets.map((p) => ({ id: p.date, label: p.label }))} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  box: { flexDirection: "row", alignItems: "center", borderWidth: 1, padding: 8 },
  date: { flex: 1 },
  step: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
});
