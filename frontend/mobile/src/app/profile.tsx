import { formatDate } from "@smarthost/shared";
import { AppText, IdConsentCard, InfoRow, Plate, QueryView, Screen, SectionHeader } from "@/components";
import { useTenantHome } from "@/hooks/use-tenant";
import { useAuth } from "@/providers/auth-provider";

export default function Profile() {
  const { user } = useAuth();
  const query = useTenantHome();
  return (
    <Screen refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
      <SectionHeader title="Tài khoản" />
      <Plate style={{ gap: 0, paddingVertical: 4 }}>
        <InfoRow label="Họ và tên" value={user?.fullName ?? "—"} />
        <InfoRow label="Email" value={user?.email ?? "—"} divider />
        <InfoRow label="Số điện thoại" value={user?.phone ?? "—"} divider />
      </Plate>
      <QueryView query={query} rows={1}>
        {(home) =>
          home ? (
            <>
              <SectionHeader title="Hồ sơ thuê" />
              <Plate style={{ gap: 0, paddingVertical: 4 }}>
                <InfoRow label="Họ và tên" value={home.tenant.full_name} />
                <InfoRow label="Số điện thoại" value={home.tenant.phone} divider />
                <InfoRow label="Ngày sinh" value={home.tenant.date_of_birth ? formatDate(home.tenant.date_of_birth) : "—"} divider />
                <InfoRow label="Nghề nghiệp" value={home.tenant.occupation ?? "—"} divider />
                <InfoRow label="CCCD" value={home.tenant.id_number_last4 ? `•••• ${home.tenant.id_number_last4}` : "Chưa có"} divider />
                <InfoRow
                  label="Khẩn cấp"
                  value={home.tenant.emergency_contact_name ? `${home.tenant.emergency_contact_name} · ${home.tenant.emergency_contact_phone ?? ""}` : "—"}
                  divider
                />
              </Plate>
              <AppText variant="caption" tone="muted">
                Cần sửa? Liên hệ chủ nhà.
              </AppText>
              <SectionHeader title="Quyền riêng tư" />
              <IdConsentCard consentAt={home.tenant.id_consent_at} />
            </>
          ) : (
            <AppText variant="body" tone="muted">
              Chưa liên kết hồ sơ thuê.
            </AppText>
          )
        }
      </QueryView>
    </Screen>
  );
}
