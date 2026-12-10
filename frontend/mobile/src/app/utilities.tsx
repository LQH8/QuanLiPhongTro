import { Droplets, Zap } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import { calcConsumption, formatNumber, formatPeriod, UTILITY_LABEL } from "@smarthost/shared";
import type { UtilityReading } from "@smarthost/types";
import { AppText, EmptyState, IconTile, Plate, QueryView, Screen, SectionHeader } from "@/components";
import { useTenantReadings } from "@/hooks/use-tenant";
import { numericStyle, useTheme } from "@/theme";

export default function Utilities() {
  const query = useTenantReadings();
  return (
    <Screen refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
      <QueryView query={query}>
        {(readings) => {
          if (readings.length === 0) return <EmptyState title="Chưa có chỉ số điện nước" />;
          const periods = [...new Set(readings.map((r) => r.period))];
          return periods.map((period) => {
            const ofPeriod = readings.filter((r) => r.period === period);
            return (
              <View key={period} style={{ gap: 10 }}>
                <SectionHeader title={formatPeriod(period)} />
                <Plate style={{ gap: 0, paddingVertical: 4 }}>
                  {ofPeriod.map((r, i) => (
                    <ReadingRow key={r.id} r={r} divider={i > 0} />
                  ))}
                </Plate>
              </View>
            );
          });
        }}
      </QueryView>
    </Screen>
  );
}

function ReadingRow({ r, divider }: { r: UtilityReading; divider: boolean }) {
  const { colors } = useTheme();
  const meta = UTILITY_LABEL[r.utility_type];
  const electric = r.utility_type === "electricity";
  return (
    <View style={[styles.row, divider && { borderTopWidth: 1, borderTopColor: colors.border }]}>
      <IconTile icon={electric ? Zap : Droplets} tone={electric ? "amber" : "blue"} size={44} />
      <View style={{ flex: 1 }}>
        <AppText variant="bodyStrong">{meta.label}</AppText>
        <AppText variant="caption" tone="muted" style={numericStyle}>
          {formatNumber(r.previous_value)} → {formatNumber(r.current_value)}
          {r.meter_reset ? " · thay đồng hồ" : ""}
        </AppText>
      </View>
      <AppText variant="heading" style={numericStyle}>
        {formatNumber(calcConsumption(r))} {meta.unit}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
});
