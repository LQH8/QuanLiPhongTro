import { useState } from "react";
import { ShieldCheck } from "lucide-react-native";
import { Alert, View } from "react-native";
import { CONSENT_PURPOSE_TEXT, formatDate } from "@smarthost/shared";
import { useIdConsent } from "@/hooks/use-tenant-extras";
import { AppText } from "./app-text";
import { Button } from "./button";
import { Plate } from "./card";
import { IconTile } from "./icon-tile";

/** The renter's own switch for storing CCCD details: agree, or withdraw and have them erased. */
export function IdConsentCard({ consentAt }: { consentAt: string | null }) {
  const change = useIdConsent();
  const [error, setError] = useState<string | null>(null);
  const run = async (grant: boolean) => {
    const r = await change.mutateAsync(grant).catch(() => null);
    setError(r?.ok ? null : (r?.error.message ?? "Chưa lưu được. Kiểm tra kết nối mạng rồi thử lại."));
  };
  const withdraw = () =>
    Alert.alert(
      "Rút đồng ý?",
      "Mã đối chiếu và 4 số cuối CCCD bị xóa khỏi hồ sơ, chủ nhà được báo và có thể cần xác minh lại khi lập hợp đồng. Văn bản hợp đồng đã lập và nhật ký hệ thống vẫn giữ 4 số cuối.",
      [
        { text: "Quay lại", style: "cancel" },
        { text: "Rút đồng ý", style: "destructive", onPress: () => void run(false) },
      ],
    );
  return (
    <Plate style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <IconTile icon={ShieldCheck} tone={consentAt ? "teal" : "gray"} size={44} />
        <AppText variant="subheading" style={{ flex: 1 }}>
          {consentAt ? `Bạn đã đồng ý ngày ${formatDate(consentAt)}` : "Bạn chưa đồng ý lưu CCCD"}
        </AppText>
      </View>
      <AppText variant="body" tone="muted">
        {CONSENT_PURPOSE_TEXT}
      </AppText>
      {error ? (
        <AppText variant="body" tone="danger" accessibilityRole="alert">
          {error}
        </AppText>
      ) : null}
      {consentAt ? (
        <Button title="Rút đồng ý" variant="danger" loading={change.isPending} onPress={withdraw} />
      ) : (
        <Button title="Tôi đồng ý" loading={change.isPending} onPress={() => void run(true)} />
      )}
    </Plate>
  );
}
