import { router } from "expo-router";
import { AirVent, Armchair, Droplets, Ellipsis, Plus, Wifi, Zap } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import { formatRelative, MAINTENANCE_PRIORITY, MAINTENANCE_STATUS } from "@smarthost/shared";
import type { MaintenanceCategory } from "@smarthost/types";
import { AppText, Button, EmptyState, FadeIn, IconTile, Plate, QueryView, Screen, StatusBadge, type TileTone } from "@/components";
import { useTenantMaintenance } from "@/hooks/use-tenant";
import { useTheme } from "@/theme";

const CATEGORY_ICON: Record<MaintenanceCategory, { icon: typeof Zap; tone: TileTone }> = {
  electric: { icon: Zap, tone: "amber" },
  plumbing: { icon: Droplets, tone: "blue" },
  appliance: { icon: AirVent, tone: "blue" },
  furniture: { icon: Armchair, tone: "navy" },
  internet: { icon: Wifi, tone: "green" },
  other: { icon: Ellipsis, tone: "gray" },
};

export default function Maintenance() {
  const query = useTenantMaintenance();
  const { colors } = useTheme();
  return (
    <Screen
      refreshing={query.isRefetching}
      onRefresh={() => void query.refetch()}
      footer={
        <Button
          title="Báo sửa chữa"
          size="lg"
          icon={<Plus size={20} strokeWidth={2.2} color={colors.accentForeground} />}
          onPress={() => router.push("/maintenance-request")}
        />
      }>
      <QueryView query={query}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="Chưa có yêu cầu nào" />
          ) : (
            <Plate flush>
              {items.map((m, i) => {
                const look = CATEGORY_ICON[m.category] ?? CATEGORY_ICON.other;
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
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 2 },
});
