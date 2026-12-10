import { Landmark, ListChecks, Palette, UserRound } from "lucide-react";
import { formatVND } from "@smarthost/shared";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { InfoList } from "@/components/owner/info-list";
import { ownerContext } from "@/lib/page";
import { MotionPreferenceControl } from "./motion-preference";

export const metadata = { title: "Cài đặt" };

export default async function SettingsPage() {
  const { user, ds, ownerId } = await ownerContext("settings.manage");
  const [accounts, services] = await Promise.all([ds.listBankAccounts(ownerId), ds.listServices(ownerId)]);
  return (
    <>
      <PageHeader title="Cài đặt" />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>
              <IconTile icon={Landmark} tone="green" size="sm" /> Tài khoản nhận tiền
            </CardTitle>
          </CardHeader>
          <div className="px-5 pb-5 pt-3">
            {accounts.length === 0 ? (
              <EmptyState icon={Landmark} title="Chưa có tài khoản" />
            ) : (
              <ul className="space-y-3">
                {accounts.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-3 rounded-xl bg-surface-muted p-4 text-[15px]">
                    <span className="min-w-0">
                      <span className="block font-semibold">{a.bank_name}</span>
                      <span className="block tabular-nums text-muted-foreground-subtle">
                        {a.account_number} · {a.account_name}
                      </span>
                    </span>
                    {a.is_default ? <Badge tone="success">Mặc định</Badge> : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>
              <IconTile icon={UserRound} tone="navy" size="sm" /> Hồ sơ
            </CardTitle>
          </CardHeader>
          <div className="px-5 pb-4 pt-1">
            <InfoList
              rows={[
                { label: "Họ tên", value: user.fullName },
                { label: "Email", value: user.email ?? "Chưa có" },
              ]}
            />
          </div>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>
              <IconTile icon={ListChecks} tone="blue" size="sm" /> Dịch vụ hằng tháng
            </CardTitle>
          </CardHeader>
          <div className="px-5 pb-4 pt-1">
            {services.length === 0 ? (
              <EmptyState icon={ListChecks} title="Chưa có dịch vụ" />
            ) : (
              <InfoList
                rows={services.map((s) => ({
                  label: s.name,
                  value: `${formatVND(s.unit_price_amount)}/${s.unit}${s.pricing_type === "per_person" ? " (theo người)" : ""}`,
                }))}
              />
            )}
          </div>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>
              <IconTile icon={Palette} tone="navy" size="sm" /> Giao diện
            </CardTitle>
          </CardHeader>
          <div className="px-5 pb-5 pt-3">
            <MotionPreferenceControl />
          </div>
        </Card>
      </div>
    </>
  );
}
