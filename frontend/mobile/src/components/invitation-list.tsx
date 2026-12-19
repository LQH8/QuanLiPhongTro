import { Briefcase, House } from "lucide-react-native";
import { Alert, StyleSheet, View } from "react-native";
import { formatDate } from "@smarthost/shared";
import type { Invitation } from "@/hooks/use-invitations";
import { useAcceptInvitation } from "@/hooks/use-invitations";
import { AppText } from "./app-text";
import { Button } from "./button";
import { Plate } from "./card";
import { IconTile } from "./icon-tile";
import { FadeIn, haptics } from "./motion";
import { StatusBadge } from "./status-badge";

const EMPLOYEE_ROLE: Record<string, string> = { MANAGER: "Quản lý", STAFF: "Nhân viên" };

/**
 * Pending invitations as cards. Tenant invitations can be accepted here; employee invitations are shown read-only
 * (the app is for renters — staff roles are accepted on the web under "Lời mời").
 */
export function InvitationList({ items }: { items: Invitation[] }) {
  const accept = useAcceptInvitation();

  const onAccept = async (inv: Invitation) => {
    const res = await accept.mutateAsync(inv.invitationId);
    if (res.ok) {
      haptics.medium();
      Alert.alert("Đã nhận lời mời", "Phòng và hóa đơn của bạn sẽ hiện ở trang chủ.");
    } else {
      Alert.alert("Chưa nhận được lời mời", res.error.message);
    }
  };

  return (
    <View style={styles.list}>
      {items.map((inv, i) => {
        const tenant = inv.kind === "tenant";
        const title = tenant
          ? `Lời mời thuê phòng từ ${inv.ownerName}`
          : `Lời mời làm ${EMPLOYEE_ROLE[inv.role] ?? "nhân viên"} cho ${inv.ownerName}`;
        const busy = accept.isPending && accept.variables === inv.invitationId;
        return (
          <FadeIn key={inv.invitationId} index={i}>
            <Plate style={styles.card}>
              <View style={styles.head}>
                <IconTile icon={tenant ? House : Briefcase} tone={tenant ? "teal" : "sky"} size={44} />
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText variant="bodyStrong">{title}</AppText>
                  <AppText variant="caption" tone="muted">
                    Gửi ngày {formatDate(inv.createdAt)}
                  </AppText>
                </View>
                {inv.sample ? <StatusBadge meta={{ label: "Mẫu", tone: "info" }} /> : null}
              </View>
              {tenant ? (
                <Button
                  title="Nhận lời mời"
                  size="lg"
                  fullWidth
                  loading={busy}
                  disabled={accept.isPending && !busy}
                  accessibilityLabel={`Nhận lời mời thuê phòng từ ${inv.ownerName}`}
                  onPress={() => void onAccept(inv)}
                />
              ) : (
                <AppText variant="body" tone="muted">
                  Mở trên web để nhận vai trò nhân viên: đăng nhập Homi bằng email này rồi vào mục Lời mời.
                </AppText>
              )}
            </Plate>
          </FadeIn>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 12 },
  card: { gap: 14 },
  head: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
});
