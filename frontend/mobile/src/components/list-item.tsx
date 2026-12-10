import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { ChevronRight } from "lucide-react-native";
import { useTheme } from "@/theme";
import { AppText } from "./app-text";

export interface ListItemProps {
  title: string;
  subtitle?: string | null;
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress?: () => void;
  showChevron?: boolean;
  /** draw the top rule (rows inside a plate are separated by 1 px rules) */
  divider?: boolean;
}

/** A list row: 56+ pt tall, optional icon tile, chevron only when it navigates. */
export function ListItem({ title, subtitle, leading, trailing, onPress, showChevron = !!onPress, divider }: ListItemProps) {
  const { colors } = useTheme();
  const content = (
    <View style={[styles.row, divider && { borderTopWidth: 1, borderTopColor: colors.border }]}>
      {leading ? <View style={styles.leading}>{leading}</View> : null}
      <View style={styles.text}>
        <AppText variant="bodyStrong" numberOfLines={1}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" tone="muted" numberOfLines={2}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {trailing}
      {showChevron ? <ChevronRight size={18} strokeWidth={1.75} color={colors.textMutedSubtle} /> : null}
    </View>
  );
  if (!onPress) return content;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
      onPress={onPress}
      style={({ pressed }) => (pressed ? { backgroundColor: colors.surfacePressed } : null)}>
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 16, minHeight: 56 },
  leading: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  text: { flex: 1, gap: 2 },
});
