import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";
import { useTheme } from "@/theme";
import { DemoBanner } from "./demo-banner";

export interface ScreenProps {
  children: ReactNode;
  /** Wrap in ScrollView (default true). */
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  edges?: Edge[];
  footer?: ReactNode;
  keyboard?: boolean;
}

/** Safe area + optional scroll/pull-to-refresh + demo banner. */
export function Screen({ children, scroll = true, refreshing = false, onRefresh, edges = ["left", "right"], footer, keyboard }: ScreenProps) {
  const { colors } = useTheme();
  const body = (
    <View style={styles.content}>
      <DemoBanner />
      {children}
    </View>
  );
  const main = scroll ? (
    <ScrollView
      contentContainerStyle={styles.scroll}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} colors={[colors.brand]} progressBackgroundColor={colors.surface} /> : undefined}>
      {body}
    </ScrollView>
  ) : (
    <View style={[styles.scroll, styles.flex]}>{body}</View>
  );
  return (
    <SafeAreaView edges={edges} style={[styles.flex, { backgroundColor: colors.background }]}>
      {keyboard ? (
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          {main}
        </KeyboardAvoidingView>
      ) : (
        main
      )}
      {footer ? <View style={[styles.footer, { borderTopColor: colors.rule, backgroundColor: colors.surface }]}>{footer}</View> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 40 },
  content: { gap: 16 },
  footer: { paddingHorizontal: 20, paddingVertical: 12, borderTopWidth: 1 },
});
