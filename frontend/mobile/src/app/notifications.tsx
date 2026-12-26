import { router, type Href } from "expo-router";
import { Bell, BellRing, ChevronRight } from "lucide-react-native";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { formatRelative, notificationTarget } from "@smarthost/shared";
import type { Notification } from "@smarthost/types";
import { AppText, EmptyState, FadeIn, IconTile, Plate, QueryView, Screen } from "@/components";
import { useNotifications } from "@/hooks/use-tenant";
import { useMarkNotificationRead } from "@/hooks/use-tenant-mutations";
import { useTheme } from "@/theme";

/** Screen a notification opens in the renter app; null = nothing to open. */
function hrefOf(n: Pick<Notification, "type" | "data">): Href | null {
  const t = notificationTarget(n);
  if (t?.screen === "invoice") return t.id ? { pathname: "/invoice/[id]", params: { id: t.id } } : "/invoices";
  if (t?.screen === "contract") return t.id ? { pathname: "/contract", params: { c: t.id } } : "/contract";
  return t?.screen === "maintenance" ? "/maintenance" : null;
}

export default function Notifications() {
  const query = useNotifications();
  const markRead = useMarkNotificationRead();
  const { colors } = useTheme();

  const open = async (n: Notification) => {
    const href = hrefOf(n);
    if (href) router.push(href);
    if (n.read_at) return;
    const res = await markRead.mutateAsync(n.id);
    // when a screen opened, a failed "đã đọc" is not worth an alert on top of it
    if (!res.ok && !href) Alert.alert("Chưa đánh dấu được", res.error.message);
  };

  return (
    <Screen refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
      <QueryView query={query}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="Không có thông báo" description="Hóa đơn mới, nhắc hạn và tiến độ sửa chữa sẽ hiện ở đây." />
          ) : (
            <Plate flush>
              {items.map((n, i) => {
                const unread = !n.read_at;
                const leads = hrefOf(n) !== null;
                return (
                  <FadeIn key={n.id} index={i}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${unread ? "Chưa đọc. " : ""}${n.title}`}
                      accessibilityHint={leads ? "Chạm để mở" : unread ? "Chạm để đánh dấu đã đọc" : undefined}
                      onPress={() => void open(n)}
                      style={({ pressed }) => [
                        styles.item,
                        i > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
                        { backgroundColor: pressed ? colors.surfacePressed : unread ? colors.infoSoft : "transparent" },
                      ]}>
                      <IconTile icon={unread ? BellRing : Bell} tone={unread ? "sky" : "gray"} size={44} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <View style={styles.row}>
                          <AppText variant={unread ? "bodyStrong" : "body"} style={{ flex: 1 }} numberOfLines={2}>
                            {n.title}
                          </AppText>
                          {unread ? <View style={[styles.dot, { backgroundColor: colors.accent }]} /> : null}
                        </View>
                        <AppText variant="body" tone="muted" numberOfLines={3}>
                          {n.body}
                        </AppText>
                        <AppText variant="caption" tone="muted">
                          {formatRelative(n.created_at)}
                        </AppText>
                      </View>
                      {leads ? <ChevronRight size={20} strokeWidth={2} color={colors.textMutedSubtle} style={styles.chevron} /> : null}
                    </Pressable>
                  </FadeIn>
                );
              })}
            </Plate>
          )
        }
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: "row", alignItems: "flex-start", gap: 12, padding: 16 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  chevron: { alignSelf: "center" },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
