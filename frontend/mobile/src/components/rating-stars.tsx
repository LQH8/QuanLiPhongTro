import { Star } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { RATING_LABEL } from "@smarthost/shared";
import { useTheme } from "@/theme";
import { AppText } from "./app-text";
import { haptics } from "./motion";

const STARS = [1, 2, 3, 4, 5] as const;
export type Rating = (typeof STARS)[number];

/** Stars of a rated repair, with the word next to them. */
export function RatingStars({ rating }: { rating: number }) {
  const { colors } = useTheme();
  const label = RATING_LABEL[rating as Rating] ?? "";
  return (
    <View accessible accessibilityLabel={`Bạn đã đánh giá ${rating}/5 sao, ${label}`} style={styles.row}>
      {STARS.map((s) => (
        <Star key={s} size={16} strokeWidth={2} color={s <= rating ? colors.warningStrong : colors.textMutedSubtle} fill={s <= rating ? colors.warningStrong : "transparent"} />
      ))}
      <AppText variant="caption" tone="warning" style={styles.word}>
        {label}
      </AppText>
    </View>
  );
}

export function RatingInput({ value, onChange }: { value: Rating | null; onChange: (r: Rating) => void }) {
  const { colors } = useTheme();
  return (
    <View style={styles.input}>
      <View accessibilityRole="radiogroup" accessibilityLabel="Mức độ hài lòng" style={styles.row}>
        {STARS.map((s) => {
          const on = value !== null && s <= value;
          return (
            <Pressable
              key={s}
              accessibilityRole="radio"
              accessibilityLabel={`${s} sao, ${RATING_LABEL[s]}`}
              accessibilityState={{ checked: value === s }}
              onPress={() => {
                haptics.light();
                onChange(s);
              }}
              style={({ pressed }) => [styles.star, { opacity: pressed ? 0.6 : 1 }]}>
              <Star size={40} strokeWidth={1.75} color={on ? colors.warningStrong : colors.textMutedSubtle} fill={on ? colors.warningStrong : "transparent"} />
            </Pressable>
          );
        })}
      </View>
      <AppText variant="heading" align="center" accessibilityLiveRegion="polite">
        {value ? RATING_LABEL[value] : "Chọn số sao"}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 2 },
  word: { marginLeft: 6 },
  input: { alignItems: "center", gap: 8 },
  star: { width: 54, height: 54, alignItems: "center", justifyContent: "center" },
});
