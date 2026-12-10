import { IdCard, Phone, UserRound } from "lucide-react";
import { formatDate } from "@smarthost/shared";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { EmptyState } from "@/components/ui/states";
import { Fact, PortalTitle } from "@/components/portal/portal-ui";
import { tenantContext } from "@/lib/page";

export const metadata = { title: "Tài khoản" };

export default async function PortalProfilePage() {
  const { user, ds } = await tenantContext();
  const home = await ds.getTenantHome(user.id);
  if (!home) return <EmptyState icon={UserRound} title="Chưa có hồ sơ người thuê" />;
  const t = home.tenant;
  const initials = t.full_name.trim().split(/\s+/).slice(-2).map((w) => w[0]).join("").toLocaleUpperCase("vi-VN");
  return (
    <>
      <PortalTitle title="Tài khoản" icon={UserRound} tone="navy" />
      <Card>
        <CardContent className="flex items-center gap-4 py-5">
          <span className="inline-flex size-16 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xl font-bold text-primary" aria-hidden>
            {initials}
          </span>
          <div className="min-w-0">
            <p className="truncate text-xl font-semibold">{t.full_name}</p>
            <p className="text-[15px] text-muted-foreground-subtle">{home.room ? `Phòng ${home.room.code} · ${home.room.propertyName}` : "Người thuê"}</p>
          </div>
        </CardContent>
      </Card>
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
              <IconTile icon={IdCard} tone="navy" size="sm" /> Giấy tờ
            </CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 sm:grid-cols-2">
              <Fact label="CCCD" value={t.id_number_last4 ? `•••• ${t.id_number_last4}` : "Chưa cung cấp"} />
              <Fact label="Ngày sinh" value={t.date_of_birth ? formatDate(t.date_of_birth) : "Chưa có"} />
              <Fact label="Nghề nghiệp" value={t.occupation ?? "Chưa có"} />
              <Fact label="Thường trú" value={t.permanent_address ?? "Chưa có"} className="sm:col-span-2" />
            </dl>
          </CardContent>
        </Card>
      </div>
      <p className="mt-4 text-[15px] text-muted-foreground-subtle">Cần sửa thông tin? Báo chủ nhà.</p>
    </>
  );
}
