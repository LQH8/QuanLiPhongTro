import { router } from "expo-router";
import { CalendarPlus, DoorOpen, Phone } from "lucide-react-native";
import { Linking, StyleSheet, View } from "react-native";
import { CONTRACT_REQUEST_STATUS, CONTRACT_REQUEST_TYPE_LABEL, formatDate, formatRelative, meterValuesText } from "@smarthost/shared";
import type { ContractRequestType } from "@smarthost/types";
import { useContractRequests, useHandovers, useLandlordContacts } from "@/hooks/use-tenant-extras";
import { useTheme } from "@/theme";
import { AppText } from "./app-text";
import { Button } from "./button";
import { Plate } from "./card";
import { InfoRow } from "./info-row";
import { MoneyText } from "./money-text";
import { SectionHeader } from "./section-header";
import { StatusBadge } from "./status-badge";

/** Ask to stay longer or to leave, and what the landlord answered. */
export function ContractRequestsSection({ contractId, living }: { contractId: string; living: boolean }) {
  const { colors } = useTheme();
  const query = useContractRequests();
  if (!query.data) return null;
  const mine = query.data.filter((r) => r.contract_id === contractId);
  const canAsk = (type: ContractRequestType) => living && !mine.some((r) => r.type === type && r.status === "pending");
  const open = (type: ContractRequestType) => router.push({ pathname: "/contract-request", params: { c: contractId, type } });
  if (!living && !mine.length) return null;
  return (
    <>
      <SectionHeader title="Gia hạn hoặc trả phòng" />
      {mine.length ? (
        <Plate flush>
          {mine.map((r, i) => (
            <View key={r.id} style={[styles.request, i > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}>
              <AppText variant="subheading">{CONTRACT_REQUEST_TYPE_LABEL[r.type]}</AppText>
              <AppText variant="body">
                {r.type === "renewal" ? "Đến ngày" : "Trả phòng ngày"} {formatDate(r.desired_date)}
              </AppText>
              {r.response_note ? <AppText variant="body">Chủ nhà: {r.response_note}</AppText> : null}
              <StatusBadge meta={CONTRACT_REQUEST_STATUS[r.status]} />
              <AppText variant="caption" tone="muted">
                Gửi {formatRelative(r.created_at)}
              </AppText>
            </View>
          ))}
        </Plate>
      ) : null}
      {canAsk("renewal") ? (
        <Button title="Yêu cầu gia hạn" variant="secondary" fullWidth icon={<CalendarPlus size={18} strokeWidth={2} color={colors.brandStrong} />} onPress={() => open("renewal")} />
      ) : null}
      {canAsk("move_out") ? (
        <Button title="Báo chuyển đi" variant="outline" fullWidth icon={<DoorOpen size={18} strokeWidth={2} color={colors.text} />} onPress={() => open("move_out")} />
      ) : null}
    </>
  );
}

/** Who to call about this room. Hidden when the landlord has not saved a phone number. */
export function LandlordSection({ contractId }: { contractId: string }) {
  const { colors } = useTheme();
  const who = useLandlordContacts().data?.find((x) => x.contractId === contractId);
  const phone = who?.phone;
  if (!who || !phone) return null;
  return (
    <>
      <SectionHeader title="Chủ nhà" />
      <Plate style={styles.report}>
        <InfoRow label="Họ tên" value={who.ownerName} />
        <InfoRow label="Điện thoại" value={phone} divider selectable />
      </Plate>
      <Button title="Gọi chủ nhà" variant="secondary" fullWidth icon={<Phone size={18} strokeWidth={2} color={colors.brandStrong} />} onPress={() => void Linking.openURL(`tel:${phone.replace(/[^0-9+]/g, "")}`)} />
    </>
  );
}

/** Handover reports and the deposit settlement (read-only). Hidden until the landlord makes one. */
export function HandoverSection({ contractId }: { contractId: string }) {
  const h = useHandovers().data?.find((x) => x.contractId === contractId);
  if (!h || (!h.moveIn && !h.moveOut)) return null;
  const s = h.settlement;
  return (
    <>
      <SectionHeader title="Biên bản bàn giao" />
      {[h.moveIn, h.moveOut].map((r) =>
        r ? (
          <Plate key={r.id} style={styles.report}>
            <AppText variant="subheading">{r.kind === "move_in" ? "Nhận phòng" : "Trả phòng"}</AppText>
            <AppText variant="caption" tone="muted">
              {r.completed_at ? `Đã ký ${formatDate(r.completed_at)}` : "Chưa ký"}
            </AppText>
            {r.kind === "move_in" && r.meter_values?.length ? <AppText variant="body">Số đồng hồ: {meterValuesText(r.meter_values)}</AppText> : null}
            {r.items.map((it, i) => (
              <InfoRow key={it.id} label={it.name} value={it.damaged_quantity ? `${it.quantity} cái, hỏng ${it.damaged_quantity}` : `${it.quantity} cái`} divider={i > 0} />
            ))}
          </Plate>
        ) : null,
      )}
      {s ? (
        <Plate style={styles.report}>
          <AppText variant="subheading">Quyết toán cọc</AppText>
          {(
            [
              ["Tiền cọc", s.deposit_amount],
              ["Trừ tiền còn nợ", s.debt_offset_amount],
              ["Trừ đền bù", s.damage_covered_amount],
              ["Hoàn lại", s.refund_amount],
              ["Còn nợ đền bù", s.damage_unpaid_amount],
            ] as const
          )
            .filter(([label, amount]) => amount || label === "Tiền cọc" || label === "Hoàn lại")
            .map(([label, amount], i) => (
              <InfoRow key={label} label={label} divider={i > 0}>
                <MoneyText amount={amount} variant="bodyStrong" />
              </InfoRow>
            ))}
        </Plate>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  request: { paddingHorizontal: 16, paddingVertical: 14, gap: 6, alignItems: "flex-start" },
  report: { gap: 4 },
});
