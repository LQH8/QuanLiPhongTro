import { router } from "expo-router";
import { CalendarClock, FileSignature, ScrollText } from "lucide-react-native";
import { Alert, StyleSheet, View } from "react-native";
import { formatDate, formatVND } from "@smarthost/shared";
import type { ContractAmendment } from "@smarthost/types";
import { useAnswerAmendment, useContractPapers } from "@/hooks/use-contract-documents";
import { useTheme } from "@/theme";
import { AppText } from "./app-text";
import { Button } from "./button";
import { Plate } from "./card";
import { IconTile } from "./icon-tile";
import { QueryView } from "./query-view";

/** Phụ lục gia hạn the landlord proposed: only the renter named on the contract answers. */
export function AmendmentCard({ amendment, isPrimary }: { amendment: ContractAmendment; isPrimary: boolean }) {
  const answer = useAnswerAmendment();
  const send = async (accept: boolean) => {
    const r = await answer.mutateAsync({ amendmentId: amendment.id, accept }).catch(() => null);
    if (!r) Alert.alert("Chưa gửi được", "Kiểm tra kết nối mạng rồi thử lại.");
    else if (!r.ok) Alert.alert("Chưa gửi được", r.error.message);
    else Alert.alert(accept ? "Đã đồng ý phụ lục" : "Đã từ chối phụ lục", accept ? "Hợp đồng đã được gia hạn." : "Hợp đồng giữ nguyên đến ngày hết hạn.");
  };
  const confirm = (accept: boolean) =>
    Alert.alert(accept ? "Đồng ý gia hạn?" : "Từ chối gia hạn?", accept ? `Hợp đồng sẽ kéo dài đến ${formatDate(amendment.new_end_date)}.` : "Hợp đồng giữ nguyên đến ngày hết hạn.", [
      { text: "Quay lại", style: "cancel" },
      { text: accept ? "Đồng ý" : "Từ chối", style: accept ? "default" : "destructive", onPress: () => void send(accept) },
    ]);
  return (
    <Plate accent="coral" style={styles.card}>
      <View style={styles.head}>
        <IconTile icon={CalendarClock} tone="coral" size={44} />
        <AppText variant="heading" style={styles.flex}>
          Phụ lục gia hạn chờ trả lời
        </AppText>
      </View>
      <AppText variant="body">
        Gia hạn đến {formatDate(amendment.new_end_date)} (hiện tại {formatDate(amendment.old_end_date)}).
      </AppText>
      <AppText variant="body">
        {amendment.new_rent_amount != null && amendment.rent_from
          ? `Tiền phòng mới ${formatVND(amendment.new_rent_amount)}/tháng từ ${formatDate(amendment.rent_from)} (hiện tại ${formatVND(amendment.old_rent_amount)}).`
          : "Tiền phòng giữ nguyên."}
      </AppText>
      {amendment.note ? <AppText variant="body">Ghi chú của chủ nhà: {amendment.note}</AppText> : null}
      {isPrimary ? (
        <View style={styles.actions}>
          <Button title="Đồng ý" style={styles.flex} loading={answer.isPending && answer.variables?.accept} disabled={answer.isPending} onPress={() => confirm(true)} />
          <Button title="Từ chối" variant="outline" style={styles.flex} loading={answer.isPending && !answer.variables?.accept} disabled={answer.isPending} onPress={() => confirm(false)} />
        </View>
      ) : (
        <AppText variant="body" tone="muted">
          Người đứng tên hợp đồng sẽ trả lời phụ lục này.
        </AppText>
      )}
    </Plate>
  );
}

/** Văn bản hợp đồng + phụ lục of one contract. */
export function ContractPapersSection({ contractId, primaryTenantId, canSign }: { contractId: string; primaryTenantId: string; canSign: boolean }) {
  const query = useContractPapers(contractId);
  const { colors } = useTheme();
  return (
    <QueryView query={query} rows={1}>
      {({ document: doc, amendment, myTenantIds }) => {
        const mine = doc?.signatures.find((s) => s.party === "tenant" && s.tenantId && myTenantIds.includes(s.tenantId));
        const toSign = !!doc && !mine && canSign;
        return (
          <>
            {amendment && canSign ? <AmendmentCard amendment={amendment} isPrimary={myTenantIds.includes(primaryTenantId)} /> : null}
            <Plate accent={toSign ? "coral" : undefined} style={styles.card}>
              <View style={styles.head}>
                <IconTile icon={FileSignature} tone={toSign ? "coral" : doc ? "sky" : "gray"} size={44} />
                <View style={styles.flex}>
                  <AppText variant="heading">Văn bản hợp đồng</AppText>
                  {doc ? (
                    <AppText variant="caption" tone="muted">
                      Phiên bản {doc.version}, lập {formatDate(doc.createdAt)}
                    </AppText>
                  ) : null}
                </View>
              </View>
              {doc ? (
                <>
                  <View>
                    <AppText variant="body">Bên cho thuê: {doc.signatures.some((s) => s.party === "owner") ? "đã ký" : "chưa ký"}</AppText>
                    <AppText variant="body">Bạn: {mine ? `đã ký ${formatDate(mine.signedAt)}` : "chưa ký"}</AppText>
                  </View>
                  <Button
                    title={toSign ? "Đọc và ký hợp đồng" : "Đọc toàn văn hợp đồng"}
                    variant={toSign ? "primary" : "secondary"}
                    fullWidth
                    icon={<ScrollText size={18} strokeWidth={2} color={toSign ? colors.accentForeground : colors.brandStrong} />}
                    onPress={() => router.push({ pathname: "/contract-document", params: { c: contractId } })}
                  />
                </>
              ) : (
                <AppText variant="body" tone="muted">
                  {canSign ? "Chủ nhà chưa lập văn bản hợp đồng trên Homi. Khi có, bạn sẽ đọc và ký ngay tại đây." : "Hợp đồng này không có văn bản trên Homi."}
                </AppText>
              )}
            </Plate>
          </>
        );
      }}
    </QueryView>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  flex: { flex: 1 },
  actions: { flexDirection: "row", gap: 10 },
});
