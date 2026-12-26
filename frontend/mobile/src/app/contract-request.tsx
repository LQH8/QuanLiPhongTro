import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import type { ContractRequestType, TenantContract } from "@smarthost/types";
import { addDays, extendEndDate, formatDate, todayVN } from "@smarthost/shared";
import { AppText, Button, DateStepper, EmptyState, haptics, Plate, QueryView, Screen, TextField } from "@/components";
import { useTenantContracts } from "@/hooks/use-tenant";
import { useSendContractRequest } from "@/hooks/use-tenant-extras";
import { useTheme } from "@/theme";

function RequestForm({ contract: c, type }: { contract: TenantContract; type: ContractRequestType }) {
  const { colors, radius } = useTheme();
  const renewal = type === "renewal";
  const today = todayVN();
  const lapsed = c.end_date < today;
  const notice = c.notice_days ?? 30;
  const earliest = addDays(today, notice);
  const from = lapsed ? today : c.end_date;
  const presets = renewal
    ? [6, 12, 24].map((m) => ({ label: m === 6 ? "Thêm 6 tháng" : `Thêm ${m / 12} năm`, date: extendEndDate(from, m) }))
    : [
        { label: `Báo trước ${notice} ngày`, date: earliest },
        ...(c.end_date > earliest ? [{ label: "Hết hợp đồng", date: c.end_date }] : []),
      ];
  const [date, setDate] = useState(presets[renewal ? 1 : 0]!.date);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const send = useSendContractRequest();
  const short = !renewal && date < c.end_date && date < earliest;
  const submit = async () => {
    setError(null);
    const r = await send.mutateAsync({ contractId: c.id, type, desiredDate: date, note: note.trim() }).catch(() => null);
    if (!r?.ok) return setError(r?.error.message ?? "Chưa gửi được. Kiểm tra kết nối mạng rồi thử lại.");
    haptics.success();
    Alert.alert("Đã gửi yêu cầu", "Chủ nhà nhận được ngay. Câu trả lời sẽ hiện trong mục Hợp đồng.");
    router.back();
  };
  return (
    <View style={styles.form}>
      <Plate accent={renewal ? "sky" : "coral"}>
        <AppText variant="heading">Phòng {c.roomCode}</AppText>
        <AppText variant="body" tone="muted">
          {lapsed ? "Đã hết hạn" : "Hết hạn"} ngày {formatDate(c.end_date)}
        </AppText>
      </Plate>
      <DateStepper label={renewal ? "Muốn gia hạn đến ngày" : "Ngày dự kiến trả phòng"} value={date} min={renewal ? addDays(from, 1) : today} presets={presets} onChange={setDate} />
      {short ? (
        <View accessibilityRole="alert" style={[styles.warn, { backgroundColor: colors.coralSoft, borderRadius: radius.md }]}>
          <AppText variant="body">
            Hợp đồng còn hiệu lực đến {formatDate(c.end_date)} và cần báo trước {notice} ngày (sớm nhất {formatDate(earliest)}). Trả phòng sớm hơn cần chủ nhà đồng ý, nếu không có thể bị coi là đơn phương chấm dứt trái quy định (Luật Nhà ở 2023 Điều 172) và ảnh hưởng tới tiền cọc.
          </AppText>
        </View>
      ) : null}
      <TextField
        label="Lời nhắn cho chủ nhà"
        multiline
        maxLength={1000}
        value={note}
        onChangeText={setNote}
        placeholder={renewal ? "VD: Mình muốn thuê thêm 1 năm, giữ giá cũ nếu được." : "VD: Mình chuyển công tác, trả phòng buổi sáng."}
        hint={renewal ? undefined : "Chủ nhà sẽ hẹn ngày kiểm tra phòng và quyết toán tiền cọc."}
      />
      {error ? (
        <AppText variant="body" tone="danger" accessibilityRole="alert">
          {error}
        </AppText>
      ) : null}
      <Button title="Gửi yêu cầu" size="lg" fullWidth haptic="medium" loading={send.isPending} onPress={() => void submit()} />
    </View>
  );
}

export default function ContractRequestScreen() {
  const { c: contractId, type } = useLocalSearchParams<{ c?: string; type?: string }>();
  const query = useTenantContracts();
  return (
    <Screen>
      <QueryView query={query} rows={2}>
        {(contracts) => {
          const c = contracts.find((x) => x.id === contractId);
          if (!c || c.status !== "active" || c.leftAt) return <EmptyState title="Hợp đồng không còn hiệu lực" description="Chỉ gửi được yêu cầu cho hợp đồng đang thuê." />;
          return <RequestForm contract={c} type={type === "move_out" ? "move_out" : "renewal"} />;
        }}
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({ form: { gap: 20 }, warn: { padding: 14 } });
