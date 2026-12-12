import { Bell, BellRing } from "lucide-react-native";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { formatRelative } from "@smarthost/shared";
import { AppText, EmptyState, FadeIn, IconTile, Plate, QueryView, Screen } from "@/components";
import { useNotifications } from "@/hooks/use-tenant";
import { useMarkNotificationRead } from "@/hooks/use-tenant-mutations";
import { useTheme } from "@/theme";

export default function Notifications() {
  const query = useNotifications();
  const markRead = useMarkNotificationRead();
  const { colors } = useTheme();

  const open = async (id: string, isRead: boolean) => {
    if (isRead) return;
    const res = await markRead.mutateAsync(id);
    if (!res.ok) Alert.alert("Chưa đánh dấu được", res.error.message);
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
                return (
                  <FadeIn key={n.id} index={i}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${unread ? "Chưa đọc. " : ""}${n.title}`}
                      accessibilityHint={unread ? "Chạm để đánh dấu đã đọc" : undefined}
                      onPress={() => void open(n.id, !unread)}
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
  dot: { width: 10, height: 10, borderRadius: 5 },
});
