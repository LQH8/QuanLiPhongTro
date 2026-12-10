import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useTheme } from "@/theme";
import { AppText } from "./app-text";
import { Button } from "./button";
import { LogoMark, Skeleton } from "./motion";

/** Empty state: says what is missing and what happens next. Text only, no illustration. */
export function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <View style={styles.center}>
      <AppText variant="heading" align="center">
        {title}
      </AppText>
      {description ? (
        <AppText variant="body" tone="muted" align="center">
          {description}
        </AppText>
      ) : null}
      {action}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { colors, radius } = useTheme();
  return (
    <View style={[styles.error, { borderColor: colors.danger, backgroundColor: colors.dangerSoft, borderRadius: radius.md }]} accessibilityRole="alert">
      <AppText variant="label" tone="danger">
        Không tải được dữ liệu
      </AppText>
      <AppText variant="body">{message}</AppText>
      {onRetry ? <Button title="Thử lại" variant="outline" onPress={onRetry} /> : null}
    </View>
  );
}

/**
 * Initial-load placeholder: the Homi mark with a pulsing window, then shimmering plates in the shape of the content.
 * Pull-to-refresh keeps the native RefreshControl instead (content stays on screen).
 */
export function LoadingBlock({ rows = 3 }: { rows?: number }) {
  return (
    <View style={styles.loading} accessible accessibilityLabel="Đang tải" accessibilityRole="progressbar">
      <View style={styles.mark}>
        <LogoMark variant="loader" size={36} />
      </View>
      <Skeleton height={132} />
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} height={64} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center", gap: 10, paddingVertical: 40, paddingHorizontal: 24 },
  error: { gap: 10, padding: 16, borderWidth: 1 },
  loading: { gap: 12 },
  mark: { alignItems: "center", paddingVertical: 4 },
});
