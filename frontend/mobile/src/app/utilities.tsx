import { Droplets, Layers, Zap } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { calcConsumption, formatNumber, formatPeriod, UTILITY_LABEL } from "@smarthost/shared";
import type { UtilityReading, UtilityType } from "@smarthost/types";
import { AppText, EmptyState, FadeIn, IconTile, Plate, QueryView, Screen, SectionHeader, tileColors, type TileTone } from "@/components";
import { useTenantReadings } from "@/hooks/use-tenant";
import { fonts, numericStyle, UTILITY_TONE, useTheme } from "@/theme";

type Filter = "all" | UtilityType;
const FILTERS: { value: Filter; label: string; icon: typeof Zap; tone: TileTone }[] = [
  { value: "all", label: "Tất cả", icon: Layers, tone: "teal" },
  { value: "electricity", label: "Điện", icon: Zap, tone: UTILITY_TONE.electricity },
  { value: "water", label: "Nước", icon: Droplets, tone: UTILITY_TONE.water },
];

/** Segmented filter: the selected segment fills with its own hue (electricity coral, water sky) — text + icon too. */
function FilterBar({ value, onChange }: { value: Filter; onChange: (v: Filter) => void }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.segment, { backgroundColor: colors.surfaceMuted }]} accessibilityRole="tablist">
      {FILTERS.map((f) => {
        const selected = f.value === value;
        const t = tileColors(f.tone, colors);
        const Icon = f.icon;
        return (
          <Pressable
            key={f.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={f.label}
            onPress={() => onChange(f.value)}
            style={[styles.segItem, selected && { backgroundColor: colors.surface, borderColor: t.solid }]}>
            <Icon size={18} strokeWidth={2.2} color={selected ? t.fg : colors.textMutedSubtle} />
            <AppText variant="bodyStrong" style={{ color: selected ? t.fg : colors.textMutedSubtle, fontFamily: selected ? fonts.bold : fonts.semibold }}>
              {f.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function Utilities() {
  const query = useTenantReadings();
  const [filter, setFilter] = useState<Filter>("all");
  return (
    <Screen refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
      <FilterBar value={filter} onChange={setFilter} />
      <QueryView query={query}>
        {(all) => {
          const readings = filter === "all" ? all : all.filter((r) => r.utility_type === filter);
          if (readings.length === 0)
            return <EmptyState title="Chưa có chỉ số điện nước" description="Chỉ số sẽ hiện sau khi chủ nhà ghi đồng hồ cuối tháng." />;
          const periods = [...new Set(readings.map((r) => r.period))];
          return periods.map((period, pi) => {
            const ofPeriod = readings.filter((r) => r.period === period);
            return (
              <FadeIn key={period} index={pi} style={{ gap: 10 }}>
                <SectionHeader title={formatPeriod(period)} />
                <Plate style={{ gap: 0, paddingVertical: 4 }}>
                  {ofPeriod.map((r, i) => (
                    <ReadingRow key={r.id} r={r} divider={i > 0} />
                  ))}
                </Plate>
              </FadeIn>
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
  const tone = UTILITY_TONE[r.utility_type];
  const t = tileColors(tone, colors);
  return (
    <View style={[styles.row, divider && { borderTopWidth: 1, borderTopColor: colors.border }]}>
      <IconTile icon={electric ? Zap : Droplets} tone={tone} size={44} />
      <View style={{ flex: 1 }}>
        <AppText variant="bodyStrong">{meta.label}</AppText>
        <AppText variant="caption" tone="muted" style={numericStyle}>
          {formatNumber(r.previous_value)} → {formatNumber(r.current_value)}
          {r.meter_reset ? " · thay đồng hồ" : ""}
        </AppText>
      </View>
      <AppText variant="heading" style={[numericStyle, { color: t.fg }]}>
        {formatNumber(calcConsumption(r))} {meta.unit}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  segment: { flexDirection: "row", borderRadius: 16, padding: 4, gap: 4 },
  segItem: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "transparent",
  },
});
