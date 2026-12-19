import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { useTheme } from "@/theme";
import { AppText } from "./app-text";
import { Button } from "./button";
import { LogoMark, Skeleton } from "./motion";

type Mood = "empty" | "error" | "forbidden";

/** Small brand illustration: a house with a lit window (empty), a cracked roof (error) or a lock (forbidden). */
export function StateIllustration({ mood = "empty", size = 112 }: { mood?: Mood; size?: number }) {
  const { colors } = useTheme();
  const ground = mood === "error" ? colors.dangerSoft : mood === "forbidden" ? colors.warningSoft : colors.brandSoft;
  const ink = mood === "error" ? colors.dangerStrong : mood === "forbidden" ? colors.warningStrong : colors.brandStrong;
  return (
    <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Svg width={size} height={size} viewBox="0 0 120 120">
        <Circle cx={60} cy={62} r={52} fill={ground} />
        <Path d="M30 96 H90" stroke={colors.rule} strokeWidth={3} strokeLinecap="round" />
        <Path d="M38 96 V58 L60 40 L82 58 V96" fill={colors.surface} stroke={ink} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" />
        {mood === "empty" ? (
          <>
            <Rect x={50} y={64} width={20} height={11} rx={3} fill={colors.window} />
            <Circle cx={92} cy={30} r={4} fill={colors.coral} />
            <Circle cx={24} cy={44} r={3} fill={colors.info} />
          </>
        ) : mood === "error" ? (
          <>
            <Path d="M56 46 l5 8 -6 5 5 8" stroke={ink} strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" />
            <Rect x={50} y={72} width={20} height={11} rx={3} fill={colors.rule} />
          </>
        ) : (
          <>
            <Rect x={49} y={70} width={22} height={17} rx={4} fill={ink} />
            <Path d="M53 70 v-5 a7 7 0 0 1 14 0 v5" stroke={ink} strokeWidth={3.5} fill="none" />
          </>
        )}
      </Svg>
    </View>
  );
}

/** Empty state: illustration, what is missing, and what happens next. */
export function EmptyState({ title, description, action, compact }: { title: string; description?: string; action?: ReactNode; compact?: boolean }) {
  return (
    <View style={[styles.center, compact && styles.compact]}>
      <StateIllustration mood="empty" size={compact ? 80 : 112} />
      <AppText variant="heading" align="center">
        {title}
      </AppText>
      {description ? (
        <AppText variant="body" tone="muted" align="center" style={styles.desc}>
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
    <View style={[styles.error, { borderColor: colors.dangerSoft, backgroundColor: colors.surface, borderRadius: radius.xl }]} accessibilityRole="alert">
      <StateIllustration mood="error" size={88} />
      <AppText variant="heading" tone="danger" align="center">
        Không tải được dữ liệu
      </AppText>
      <AppText variant="body" tone="muted" align="center">
        {message}
      </AppText>
      {onRetry ? <Button title="Thử lại" variant="primary" fullWidth onPress={onRetry} /> : null}
    </View>
  );
}

/** Not allowed to see this (RLS / role). */
export function ForbiddenState({ description = "Tài khoản của bạn không có quyền xem mục này." }: { description?: string }) {
  return (
    <View style={styles.center} accessibilityRole="alert">
      <StateIllustration mood="forbidden" />
      <AppText variant="heading" align="center">
        Không có quyền truy cập
      </AppText>
      <AppText variant="body" tone="muted" align="center" style={styles.desc}>
        {description}
      </AppText>
    </View>
  );
}

/**
 * Initial-load placeholder: the Homi mark with a pulsing window, then shimmering cards in the shape of the content.
 * Pull-to-refresh keeps the native RefreshControl instead (content stays on screen).
 */
export function LoadingBlock({ rows = 3 }: { rows?: number }) {
  return (
    <View style={styles.loading} accessible accessibilityLabel="Đang tải" accessibilityRole="progressbar">
      <View style={styles.mark}>
        <LogoMark variant="loader" size={36} />
      </View>
      <Skeleton height={148} radius={28} />
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} height={68} radius={20} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center", gap: 10, paddingVertical: 32, paddingHorizontal: 24 },
  compact: { paddingVertical: 16 },
  desc: { maxWidth: 320 },
  error: { gap: 10, padding: 20, borderWidth: 1, alignItems: "center" },
  loading: { gap: 12 },
  mark: { alignItems: "center", paddingVertical: 4 },
});
