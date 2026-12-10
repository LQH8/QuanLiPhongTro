import { FileText } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import { CONTRACT_STATUS, formatDate } from "@smarthost/shared";
import { AppText, EmptyState, IconTile, InfoRow, MoneyText, Plate, QueryView, Screen, SectionHeader, StatusBadge, VerifiedBadge } from "@/components";
import { useTenantContract } from "@/hooks/use-tenant";

export default function ContractScreen() {
  const query = useTenantContract();
  return (
    <Screen refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
      <QueryView query={query}>
        {(c) => {
          if (!c) return <EmptyState title="Chưa có hợp đồng" />;
          // verified only when the system holds a signature date on an active contract
          const signedActive = c.status === "active" && !!c.signed_at;
          return (
            <>
              <Plate style={styles.head}>
                <View style={styles.headRow}>
                  <IconTile icon={FileText} tone="navy" size={52} />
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
                    text={`Đã ký · hiệu lực đến ${formatDate(c.end_date)}`}
                    tone="info"
                    accessibilityLabel={`Hợp đồng đã ký, đang hiệu lực đến ${formatDate(c.end_date)}`}
                  />
                ) : (
                  <StatusBadge meta={CONTRACT_STATUS[c.status]} />
                )}
              </Plate>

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
                  <MoneyText amount={c.rent_amount} variant="bodyStrong" />
                </InfoRow>
                <InfoRow label="Tiền cọc" divider>
                  <MoneyText amount={c.deposit_amount} variant="bodyStrong" />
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
  head: { gap: 14 },
  headRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  rows: { gap: 0, paddingVertical: 4 },
});
