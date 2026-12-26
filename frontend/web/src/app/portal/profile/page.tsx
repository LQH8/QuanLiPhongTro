import { IdCard, Lock, Phone, ShieldCheck, UserRound, Scale } from "lucide-react";
import { formatDate, formatDateTime } from "@smarthost/shared";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { EmptyState } from "@/components/ui/states";
import { HeroCard } from "@/components/ui/hero-card";
import { Fact, PortalTitle } from "@/components/portal/portal-ui";
import { PrivacyControls } from "@/components/portal/privacy-card";
import { isDemoMode } from "@/lib/env";
import { tenantContext } from "@/lib/page";
import { initials } from "@/lib/utils";

export const metadata = { title: "Tài khoản" };

export default async function PortalProfilePage() {
  const { user, ds } = await tenantContext();
  const home = await ds.getTenantHome(user.id);
  if (!home) return <EmptyState icon={UserRound} title="Chưa có hồ sơ người thuê" description="Chủ nhà sẽ tạo hồ sơ khi thêm bạn vào hợp đồng." />;
  const t = home.tenant;
  return (
    <>
      <PortalTitle title="Tài khoản" icon={UserRound} tone="navy" />
      <HeroCard className="flex items-center gap-4 p-6">
        <span className="grid size-18 shrink-0 place-items-center rounded-3xl bg-surface font-display text-2xl font-extrabold text-secondary-hover shadow-card" aria-hidden>
          {initials(t.full_name)}
        </span>
        <div className="min-w-0">
          <p className="truncate font-display text-[24px] font-extrabold text-hero-foreground">{t.full_name}</p>
          <p className="text-[15px] text-hero-muted">{home.room ? `Phòng ${home.room.code} · ${home.room.propertyName}` : "Người thuê"}</p>
        </div>
      </HeroCard>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>
              <IconTile icon={Phone} tone="green" size="sm" /> Liên hệ
            </CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 sm:grid-cols-2">
              <Fact label="Số điện thoại" value={t.phone} />
              <Fact label="Email" value={user.email ?? t.email ?? "Chưa có"} />
              <Fact
                label="Người liên hệ khẩn cấp"
                value={t.emergency_contact_name ? `${t.emergency_contact_name} · ${t.emergency_contact_phone ?? ""}` : "Chưa có"}
                className="sm:col-span-2"
              />
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>
              <IconTile icon={IdCard} tone="sky" size="sm" /> Giấy tờ
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* CCCD: only the last 4 digits are ever stored/shown; the photo lives in a private bucket and is not rendered here. */}
            <div className="flex items-center gap-4 rounded-2xl border border-border bg-surface-muted p-4">
              <span aria-hidden className="relative grid h-14 w-22 shrink-0 place-items-center overflow-hidden rounded-xl bg-info-soft ring-1 ring-inset ring-info/20">
                <span className="absolute inset-2 rounded-md bg-info/25 blur-[3px]" />
                <Lock className="relative size-5 text-info-strong" />
              </span>
              <div className="min-w-0">
                <p className="text-[13px] text-muted-foreground-subtle">Căn cước công dân</p>
                <p className="font-display text-[20px] font-extrabold tabular-nums tracking-widest">{t.id_number_last4 ? `•••• ${t.id_number_last4}` : "Chưa cung cấp"}</p>
                {t.id_consent_at ? (
                  <p className="mt-0.5 flex items-center gap-1 text-[13px] font-semibold text-success-strong">
                    <ShieldCheck className="size-4" aria-hidden /> Đã đồng ý lưu trữ · {formatDateTime(t.id_consent_at)}
                  </p>
                ) : null}
              </div>
            </div>
            <dl className="grid gap-4 sm:grid-cols-2">
              <Fact label="Ngày sinh" value={t.date_of_birth ? formatDate(t.date_of_birth) : "Chưa có"} />
              <Fact label="Nghề nghiệp" value={t.occupation ?? "Chưa có"} />
              <Fact label="Thường trú" value={t.permanent_address ?? "Chưa có"} className="sm:col-span-2" />
            </dl>
            <p className="text-[13px] text-muted-foreground-subtle">Homi chỉ lưu 4 số cuối CCCD; ảnh giấy tờ được cất ở kho riêng tư, không công khai.</p>
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>
              <IconTile icon={Scale} tone="navy" size="sm" /> Quyền dữ liệu của bạn
            </CardTitle>
          </CardHeader>
          <CardContent>
            <PrivacyControls consented={!!t.id_consent_at} demo={isDemoMode()} />
          </CardContent>
        </Card>
      </div>
      <p className="mt-4 text-[15px] text-muted-foreground-subtle">Cần sửa thông tin? Báo chủ nhà.</p>
    </>
  );
}
