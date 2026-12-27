import { useLocalSearchParams } from "expo-router";
import { CalendarClock, FileText, PiggyBank } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { CONTRACT_STATUS, currentRent, formatDate } from "@smarthost/shared";
import { AppText, ChoiceChips, ContractPapersSection, ContractRequestsSection, EmptyState, HandoverSection, IconTile, InfoRow, LandlordSection, MoneyText, Plate, ProgressFill, QueryView, Screen, SectionHeader, StatusBadge, VerifiedBadge } from "@/components";
import type { TenantContract } from "@smarthost/types";
import { useContractPapers } from "@/hooks/use-contract-documents";
import { useTenantContracts } from "@/hooks/use-tenant";
import { useTheme } from "@/theme";

/** Share of the contract term already lived (0…1), by calendar days. */
function elapsedRatio(start: string, end: string) {
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();
  if (!(e > s)) return 1;
  return Math.max(0, Math.min(1, (Date.now() - s) / (e - s)));
}

export default function ContractScreen() {
  const query = useTenantContracts();
  const { c: wanted } = useLocalSearchParams<{ c?: string }>();
  const [picked, setPicked] = useState<string | null>(null);
  const { colors, radius } = useTheme();
  const pick = (list: TenantContract[] | undefined) => list?.find((x) => x.id === (picked ?? wanted)) ?? list?.[0];
  const papers = useContractPapers(pick(query.data)?.id);
  return (
    <Screen refreshing={query.isRefetching} onRefresh={() => void Promise.all([query.refetch(), papers.refetch()])}>
      <QueryView query={query}>
        {(contracts) => {
          const c = pick(contracts);
          if (!c) return <EmptyState title="Chưa có hợp đồng" description="Hợp đồng thuê sẽ hiện ở đây sau khi chủ nhà mời bạn vào phòng." />;
          const living = c.status === "active" && !c.leftAt;
          // signed_at stays from an earlier version (or from before documents existed): the newest document decides when there is one
          const signedActive = living && !!papers.data && (papers.data.document ? papers.data.document.fullySigned : !!c.signed_at);
          const expiring = living && c.daysUntilEnd >= 0 && c.daysUntilEnd <= 30;
          return (
            <>
              {contracts.length > 1 ? (
                <ChoiceChips
                  label="Chọn hợp đồng"
                  value={c.id}
                  onChange={setPicked}
                  items={contracts.map((x) => ({
                    id: x.id,
                    label: `Phòng ${x.roomCode} · ${x.status === "active" && !x.leftAt ? "đang ở" : `đến ${formatDate(x.leftAt ?? x.terminated_at ?? x.end_date)}`}`,
                  }))}
                />
              ) : null}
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
                {c.leftAt && c.status === "active" ? (
                  <AppText variant="body">Bạn đã rời phòng này ngày {formatDate(c.leftAt)}. Hợp đồng vẫn hiệu lực với những người còn ở.</AppText>
                ) : null}
              </Plate>

              <ContractPapersSection contractId={c.id} primaryTenantId={c.primary_tenant_id} canSign={living} />

              {living ? (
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
                        Muốn ở tiếp? Gửi yêu cầu gia hạn cho chủ nhà ngay bên dưới.
                      </AppText>
                    </View>
                  ) : null}
                </Plate>
              ) : null}

              <LandlordSection contractId={c.id} />

              <ContractRequestsSection contractId={c.id} living={living} />

              <SectionHeader title="Thời hạn" />
              <Plate style={styles.rows}>
                <InfoRow label="Bắt đầu" value={formatDate(c.start_date)} />
                <InfoRow label="Kết thúc" value={formatDate(c.end_date)} divider />
                {living ? <InfoRow label="Còn lại" value={c.daysUntilEnd >= 0 ? `${c.daysUntilEnd} ngày` : "Đã quá hạn"} divider /> : null}
                {c.primaryTenantName ? <InfoRow label="Người đứng tên" value={c.primaryTenantName} divider /> : null}
                {living ? <InfoRow label="Số người ở" value={`${c.occupantCount} người`} divider /> : null}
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

              <HandoverSection contractId={c.id} />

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
