import * as Linking from "expo-linking";
import { useLocalSearchParams } from "expo-router";
import { ExternalLink, Square, SquareCheck } from "lucide-react-native";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { formatDate, formatDateTime, SIGNATURE_METHOD_LABEL } from "@smarthost/shared";
import type { ContractDocumentView } from "@smarthost/types";
import { AppText, Button, EmptyState, haptics, Plate, QueryView, Screen, VerifiedBadge } from "@/components";
import { useContractPapers, useSignContract } from "@/hooks/use-contract-documents";
import { useTenantContracts } from "@/hooks/use-tenant";
import { env } from "@/lib/env";
import { useTheme } from "@/theme";

/** The stored contract text, word for word (same snapshot the website prints). */
function ContractText({ doc, primaryTenantId }: { doc: ContractDocumentView; primaryTenantId: string | undefined }) {
  const { colors } = useTheme();
  const c = doc.content;
  const [y, m, d] = c.issuedOn.split("-");
  const signers = [
    { title: "Bên cho thuê", name: c.parties.find((p) => p.role === "Bên cho thuê")?.fullName, sig: doc.signatures.find((s) => s.party === "owner") },
    { title: "Bên thuê", name: c.parties.find((p) => p.role === "Bên thuê")?.fullName, sig: doc.signatures.find((s) => s.party === "tenant" && (!primaryTenantId || s.tenantId === primaryTenantId)) },
  ];
  return (
    <Plate style={styles.sheet}>
      <View style={styles.center}>
        <AppText variant="bodyStrong" align="center" style={styles.nation}>
          CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
        </AppText>
        <AppText variant="bodyStrong" align="center">
          Độc lập - Tự do - Hạnh phúc
        </AppText>
        <AppText variant="title" align="center" style={styles.title}>
          {c.title}
        </AppText>
        <AppText variant="body" selectable>
          Số: {c.contractNo}
        </AppText>
      </View>
      <View>
        {c.legalBasis.map((b) => (
          <AppText key={b} variant="caption">
            Căn cứ {b};
          </AppText>
        ))}
        <AppText variant="caption">Căn cứ nhu cầu và khả năng của hai bên.</AppText>
      </View>
      <AppText variant="body">
        {c.place ? `${c.place}, ` : ""}ngày {d} tháng {m} năm {y}, chúng tôi gồm:
      </AppText>
      {c.parties.map((p, i) => (
        <View key={`${p.role}-${i}`}>
          <AppText variant="bodyStrong">{p.role}</AppText>
          <AppText variant="body">Họ và tên: {p.fullName}</AppText>
          {p.dateOfBirth ? <AppText variant="body">Ngày sinh: {formatDate(p.dateOfBirth)}</AppText> : null}
          {p.role !== "Bên cho thuê" ? <AppText variant="body">Số thẻ căn cước: ………………{p.idLast4 ? ` (4 số cuối trên hệ thống: ${p.idLast4})` : ""}</AppText> : null}
          <AppText variant="body">Địa chỉ: {p.address?.trim() || "chưa ghi"}</AppText>
          {p.phone ? <AppText variant="body">Điện thoại: {p.phone}</AppText> : null}
        </View>
      ))}
      <AppText variant="body">Hai bên thống nhất ký kết hợp đồng thuê nhà ở với các điều khoản sau:</AppText>
      {c.sections.map((s) => (
        <View key={s.heading} style={styles.section}>
          <AppText variant="bodyStrong" accessibilityRole="header">
            {s.heading}
          </AppText>
          {s.paragraphs.map((text, i) => (
            <AppText key={i} variant="body">
              {s.paragraphs.length > 1 ? `${i + 1}. ` : ""}
              {text}
            </AppText>
          ))}
        </View>
      ))}
      <View style={styles.signers}>
        {signers.map(({ title, name, sig }) => (
          <View key={title} style={styles.signer}>
            <AppText variant="bodyStrong" align="center">
              {title}
            </AppText>
            <AppText variant="caption" align="center" tone={sig ? "success" : "muted"}>
              {sig ? `${SIGNATURE_METHOD_LABEL[sig.method]}\n${formatDateTime(sig.signedAt)}` : "Chưa ký"}
            </AppText>
            <AppText variant="body" align="center">
              {sig?.signerName ?? name ?? ""}
            </AppText>
          </View>
        ))}
      </View>
      <View style={[styles.foot, { borderTopColor: colors.border }]}>
        <AppText variant="caption" tone="muted" selectable>
          Phiên bản văn bản: {doc.version}. Mã băm SHA-256: {doc.contentHash}
        </AppText>
        <AppText variant="caption" tone="muted">
          {c.disclaimer}
        </AppText>
      </View>
    </Plate>
  );
}

/** At the end of the text, so the renter passes all of it before signing. */
function SignBox({ doc }: { doc: ContractDocumentView }) {
  const { colors } = useTheme();
  // tied to one version: a newer text has to be read and ticked again
  const [agreedTo, setAgreedTo] = useState<string | null>(null);
  const agreed = agreedTo === doc.id;
  const sign = useSignContract();
  const onSign = async () => {
    const r = await sign.mutateAsync(doc.id).catch(() => null);
    if (!r) Alert.alert("Chưa ký được", "Kiểm tra kết nối mạng rồi thử lại.");
    else if (!r.ok) Alert.alert("Chưa ký được", r.error.message);
    else {
      haptics.success();
      Alert.alert("Đã ký hợp đồng", "Chủ nhà sẽ nhận được thông báo.");
    }
  };
  const Box = agreed ? SquareCheck : Square;
  return (
    <Plate accent="coral" style={styles.sign}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: agreed }}
        onPress={() => setAgreedTo(agreed ? null : doc.id)}
        style={({ pressed }) => [styles.agree, { opacity: pressed ? 0.7 : 1 }]}>
        <Box size={26} strokeWidth={2} color={agreed ? colors.brandStrong : colors.textMutedSubtle} />
        <AppText variant="body" style={styles.flex}>
          Tôi đã đọc toàn bộ văn bản hợp đồng phiên bản {doc.version} và đồng ý ký. Tôi đồng ý dùng lần xác nhận bằng tài khoản Homi này làm chữ ký điện tử của tôi cho văn bản này.
        </AppText>
      </Pressable>
      <Button title="Ký hợp đồng" size="lg" fullWidth haptic="medium" disabled={!agreed} loading={sign.isPending} onPress={() => void onSign()} />
      <AppText variant="caption" tone="muted">
        Nếu nội dung chưa đúng, đừng ký; hãy báo chủ nhà sửa rồi lập lại văn bản.
      </AppText>
    </Plate>
  );
}

export default function ContractDocumentScreen() {
  const { c: contractId } = useLocalSearchParams<{ c?: string }>();
  const contracts = useTenantContracts();
  const papers = useContractPapers(contractId);
  const { colors } = useTheme();
  const contract = contracts.data?.find((x) => x.id === contractId);
  const canSign = !!contract && contract.status === "active" && !contract.leftAt;
  const print = async (documentId: string) => {
    try {
      await Linking.openURL(`${env.webUrl.replace(/\/$/, "")}/print/contract/${contractId}?doc=${documentId}`);
    } catch {
      Alert.alert("Không mở được trình duyệt", "Mở trang web Homi và đăng nhập cùng tài khoản để in hợp đồng.");
    }
  };
  return (
    <Screen refreshing={papers.isRefetching} onRefresh={() => void papers.refetch()}>
      <QueryView query={papers} rows={4}>
        {({ document: doc, myTenantIds }) => {
          if (!doc) return <EmptyState title="Chưa có văn bản hợp đồng" description="Khi chủ nhà lập văn bản trên Homi, bạn sẽ đọc và ký ngay tại đây." />;
          const mine = doc.signatures.find((s) => s.party === "tenant" && s.tenantId && myTenantIds.includes(s.tenantId));
          return (
            <>
              {mine ? <VerifiedBadge text={`Bạn đã ký ngày ${formatDate(mine.signedAt)}`} tone="info" accessibilityLabel={`Bạn đã ký hợp đồng ngày ${formatDate(mine.signedAt)}`} /> : null}
              <ContractText doc={doc} primaryTenantId={contract?.primary_tenant_id} />
              {!mine && canSign ? <SignBox doc={doc} /> : null}
              {env.webUrl ? (
                <Button title="In hoặc lưu PDF trên web" variant="ghost" icon={<ExternalLink size={18} strokeWidth={2} color={colors.accent} />} onPress={() => void print(doc.id)} />
              ) : null}
            </>
          );
        }}
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  sheet: { gap: 16 },
  center: { alignItems: "center" },
  title: { marginTop: 14 },
  nation: { fontSize: 14 }, // one line on a 360 pt phone
  section: { gap: 6 },
  signers: { flexDirection: "row", gap: 12 },
  signer: { flex: 1, gap: 6 },
  foot: { borderTopWidth: 1, paddingTop: 12, gap: 6 },
  sign: { gap: 14 },
  agree: { flexDirection: "row", gap: 12, minHeight: 48 },
  flex: { flex: 1 },
});
