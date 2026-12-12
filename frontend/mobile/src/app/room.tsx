import { House } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import { formatNumber, ROOM_STATUS } from "@smarthost/shared";
import { AppText, EmptyState, IconTile, InfoRow, MoneyText, Plate, QueryView, Screen, SectionHeader, StatusBadge } from "@/components";
import { useTenantHome } from "@/hooks/use-tenant";
import { useTheme } from "@/theme";

export default function RoomScreen() {
  const query = useTenantHome();
  const { colors, radius } = useTheme();
  return (
    <Screen refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
      <QueryView query={query}>
        {(home) => {
          const room = home?.room;
          if (!room) return <EmptyState title="Chưa có phòng đang thuê" />;
          return (
            <>
              <Plate style={styles.head}>
                <IconTile icon={House} tone="teal" size={52} />
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText variant="title" numberOfLines={1}>
                    Phòng {room.code}
                  </AppText>
                  <AppText variant="caption" tone="muted" numberOfLines={2}>
                    {[room.floorName, room.buildingName, room.propertyName].filter(Boolean).join(" · ")}
                  </AppText>
                  <View style={{ marginTop: 4 }}>
                    <StatusBadge meta={ROOM_STATUS[room.status]} />
                  </View>
                </View>
              </Plate>
              <Plate style={{ gap: 0, paddingVertical: 4 }}>
                <InfoRow label="Diện tích" value={room.area_m2 ? `${formatNumber(room.area_m2)} m²` : "—"} />
                <InfoRow label="Tối đa" value={`${room.max_occupants} người`} divider />
                <InfoRow label="Đang ở" value={`${room.occupantCount} người`} divider />
                <InfoRow label="Giá thuê" divider>
                  <MoneyText amount={room.base_rent_amount} variant="bodyStrong" />
                </InfoRow>
              </Plate>
              {room.amenities.length ? (
                <>
                  <SectionHeader title="Tiện nghi" />
                  <View style={styles.chips}>
                    {room.amenities.map((a) => (
                      <View key={a} style={[styles.chip, { backgroundColor: colors.infoSoft, borderRadius: radius.full }]}>
                        <AppText variant="body" style={{ color: colors.infoStrong }}>
                          {a}
                        </AppText>
                      </View>
                    ))}
                  </View>
                </>
              ) : null}
              {room.description ? (
                <Plate>
                  <AppText variant="body">{room.description}</AppText>
                </Plate>
              ) : null}
            </>
          );
        }}
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "flex-start", gap: 14 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 8 },
});
