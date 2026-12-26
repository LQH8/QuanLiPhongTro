import { CalendarClock, FileText, PiggyBank } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import { CONTRACT_STATUS, currentRent, formatDate } from "@smarthost/shared";
import { AppText, EmptyState, IconTile, InfoRow, MoneyText, Plate, ProgressFill, QueryView, Screen, SectionHeader, StatusBadge, VerifiedBadge } from "@/components";
import { useTenantContract } from "@/hooks/use-tenant";
import { useTheme } from "@/theme";

/** Share of the contract term already lived (0…1), by calendar days. */
function elapsedRatio(start: string, end: string) {
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();
  if (!(e > s)) return 1;
  return Math.max(0, Math.min(1, (Date.now() - s) / (e - s)));
}

export default function ContractScreen() {
  const query = useTenantContract();
  const { colors, radius } = useTheme();
  return (
    <Screen refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
      <QueryView query={query}>
        {(c) => {
          if (!c) return <EmptyState title="Chưa có hợp đồng" description="Hợp đồng thuê sẽ hiện ở đây sau khi chủ nhà mời bạn vào phòng." />;
          // verified only when the system holds a signature date on an active contract
          const signedActive = c.status === "active" && !!c.signed_at;
          const expiring = c.status === "active" && c.daysUntilEnd >= 0 && c.daysUntilEnd <= 30;
          return (
            <>
              <Plate style={styles.head} accent={expiring ? "coral" : "sky"}>
                <View style={styles.headRow}>
                  <IconTile icon={FileText} tone="sky" size={52} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <AppText variant="title" numberOfLines={1}>
                      Phòng {c.roomCode}
                    </AppText>
                    <AppText variant="caption" tone="muted" numberOfLines={1} selectable>
                      {c.contract_no}
                    </AppText>
                  </View>
                </View>
                {signedActive ? (
                  <VerifiedBadge
                    text={`Đã đủ chữ ký · hiệu lực đến ${formatDate(c.end_date)}`}
                    tone="info"
                    accessibilityLabel={`Hợp đồng đã ký, đang hiệu lực đến ${formatDate(c.end_date)}`}
                  />
                ) : (
                  <StatusBadge meta={CONTRACT_STATUS[c.status]} />
                )}
              </Plate>

              {c.status === "active" ? (
                <Plate style={styles.term}>
                  <View style={styles.termHead}>
                    <CalendarClock size={20} strokeWidth={2} color={expiring ? colors.coralStrong : colors.infoStrong} />
                    <AppText variant="bodyStrong" style={{ flex: 1, color: expiring ? colors.coralStrong : colors.infoStrong }}>
                      {c.daysUntilEnd >= 0 ? `Còn ${c.daysUntilEnd} ngày` : "Đã quá hạn hợp đồng"}
                      {expiring ? " · sắp hết hạn" : ""}
                    </AppText>
                  </View>
                  <ProgressFill
                    ratio={elapsedRatio(c.start_date, c.end_date)}
                    color={expiring ? colors.coral : colors.info}
                    height={10}
                    accessibilityLabel={`Thời hạn hợp đồng từ ${formatDate(c.start_date)} đến ${formatDate(c.end_date)}`}
                  />
                  <View style={styles.termDates}>
                    <AppText variant="caption" tone="muted">
                      {formatDate(c.start_date)}
                    </AppText>
                    <AppText variant="caption" tone="muted">
                      {formatDate(c.end_date)}
                    </AppText>
                  </View>
                  {expiring ? (
                    <View style={[styles.tip, { backgroundColor: colors.coralSoft, borderRadius: radius.md }]}>
                      <AppText variant="caption" tone="coral">
                        Liên hệ chủ nhà nếu bạn muốn gia hạn hợp đồng.
                      </AppText>
                    </View>
                  ) : null}
                </Plate>
              ) : null}

              <SectionHeader title="Thời hạn" />
              <Plate style={styles.rows}>
                <InfoRow label="Bắt đầu" value={formatDate(c.start_date)} />
                <InfoRow label="Kết thúc" value={formatDate(c.end_date)} divider />
                {c.status === "active" ? <InfoRow label="Còn lại" value={c.daysUntilEnd >= 0 ? `${c.daysUntilEnd} ngày` : "Đã quá hạn"} divider /> : null}
                <InfoRow label="Người đứng tên" value={c.primaryTenantName} divider />
                <InfoRow label="Số người ở" value={`${c.occupantCount} người`} divider />
              </Plate>

              <SectionHeader title="Tiền" />
              <Plate style={styles.rows}>
                <InfoRow label="Tiền thuê / tháng">
                  <MoneyText amount={currentRent(c)} variant="bodyStrong" />
                </InfoRow>
                <InfoRow label="Tiền cọc" divider>
                  <View style={styles.deposit}>
                    <PiggyBank size={18} strokeWidth={2} color={colors.warningStrong} />
                    <MoneyText amount={c.deposit_amount} variant="bodyStrong" tone="warning" />
                  </View>
                </InfoRow>
                <InfoRow label="Ngày lập hóa đơn" value={`Ngày ${c.billing_day}`} divider />
                <InfoRow label="Hạn đóng" value={`${c.payment_due_days} ngày`} divider />
              </Plate>

              {c.terms ? (
                <>
                  <SectionHeader title="Điều khoản" />
                  <Plate>
                    <AppText variant="body" selectable>
                      {c.terms}
                    </AppText>
                  </Plate>
                </>
              ) : null}
            </>
          );
        }}
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  term: { gap: 10 },
  termHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  termDates: { flexDirection: "row", justifyContent: "space-between" },
  tip: { padding: 10 },
  deposit: { flexDirection: "row", alignItems: "center", gap: 6 },
  head: { gap: 14 },
  headRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  rows: { gap: 0, paddingVertical: 4 },
});
