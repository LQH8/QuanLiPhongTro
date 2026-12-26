import { Image } from "expo-image";
import { router } from "expo-router";
import { Plus } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import { formatRelative, MAINTENANCE_PRIORITY, MAINTENANCE_STATUS } from "@smarthost/shared";
import { AppText, Button, EmptyState, FadeIn, IconTile, MAINTENANCE_CATEGORY_LOOK, Plate, QueryView, Screen, StatusBadge } from "@/components";
import { useRepairPhotoUrls, useTenantMaintenance } from "@/hooks/use-tenant";
import { useTheme } from "@/theme";

export default function Maintenance() {
  const query = useTenantMaintenance();
  const photos = useRepairPhotoUrls((query.data ?? []).flatMap((m) => m.photo_paths));
  const { colors, radius } = useTheme();
  return (
    <Screen
      refreshing={query.isRefetching}
      onRefresh={() => void query.refetch()}
      footer={
        <Button
          title="Báo sửa chữa"
          variant="coral"
          size="lg"
          haptic="medium"
          icon={<Plus size={20} strokeWidth={2.2} color={colors.accentForeground} />}
          onPress={() => router.push("/maintenance-request")}
        />
      }>
      <QueryView query={query}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="Chưa có yêu cầu nào" description="Có gì hỏng trong phòng? Chụp ảnh và báo chủ nhà chỉ trong một phút." />
          ) : (
            <Plate flush>
              {items.map((m, i) => {
                const look = MAINTENANCE_CATEGORY_LOOK[m.category] ?? MAINTENANCE_CATEGORY_LOOK.other;
                const urgent = m.priority === "urgent" || m.priority === "high";
                return (
                  <FadeIn key={m.id} index={i} style={[styles.row, i > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}>
                    <IconTile icon={look.icon} tone={look.tone} size={48} />
                    <View style={styles.main}>
                      <AppText variant="subheading" numberOfLines={2}>
                        {m.title}
                      </AppText>
                      <AppText variant="caption" tone="muted" numberOfLines={1}>
                        {formatRelative(m.created_at)}
                        {m.assigneeName ? ` · ${m.assigneeName}` : ""}
                      </AppText>
                      {m.resolution_note ? <AppText variant="body">Ghi chú: {m.resolution_note}</AppText> : null}
                      {m.photo_paths.some((p) => photos.data?.[p]) ? (
                        <View style={styles.photos}>
                          {m.photo_paths.map((p, n) =>
                            photos.data?.[p] ? (
                              <Image
                                key={p}
                                source={{ uri: photos.data[p], cacheKey: p }}
                                style={[styles.photo, { borderRadius: radius.md, backgroundColor: colors.surfaceMuted }]}
                                contentFit="cover"
                                accessibilityLabel={`Ảnh ${n + 1} của yêu cầu ${m.title}`}
                              />
                            ) : null,
                          )}
                        </View>
                      ) : null}
                      <View style={styles.badges}>
                        <StatusBadge meta={MAINTENANCE_STATUS[m.status]} />
                        {urgent ? <StatusBadge meta={MAINTENANCE_PRIORITY[m.priority]} /> : null}
                      </View>
                    </View>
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
  row: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  main: { flex: 1, gap: 4 },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  photo: { width: 72, height: 72 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 2 },
});
