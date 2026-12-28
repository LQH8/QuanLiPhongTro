import { redirect } from "next/navigation";
import { Building2, UserRound } from "lucide-react";
import { formatDate, ROLE_LABEL } from "@smarthost/shared";
import { MyProfileForm } from "@/components/forms/my-profile-form";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { PageHeader } from "@/components/ui/page-header";
import { ownerContext } from "@/lib/page";

export const metadata = { title: "Tài khoản của tôi" };

/** Managers and staff: their own details and where they work. Landlords have Cài đặt. */
export default async function MyAccountPage() {
  const { user, ds, ownerId } = await ownerContext();
  if (user.roles.includes("OWNER")) redirect("/dashboard/settings");
  // RLS: an employee may read their own row
  const me = (await ds.listEmployees(ownerId)).find((e) => e.user_id === user.id);
  const landlord = user.workplaces?.find((w) => w.ownerId === ownerId)?.ownerName;
  const role = me?.role ?? (user.roles.includes("MANAGER") ? "MANAGER" : "STAFF");
  const places = [...new Set((me?.assignments ?? []).map((a) => (a.buildingName ? `${a.propertyName}, ${a.buildingName}` : a.propertyName)))];
  const work: Array<[string, string]> = [
    ...(landlord ? ([["Chủ trọ", landlord]] as Array<[string, string]>) : []),
    ["Vai trò", ROLE_LABEL[role]],
    ["Phụ trách", role === "MANAGER" ? "Mọi khu trọ" : places.join("; ") || "Chưa được giao khu nào"],
    ...(me?.joined_at ? ([["Tham gia", formatDate(me.joined_at)]] as Array<[string, string]>) : []),
  ];
  return (
    <>
      <PageHeader title="Tài khoản của tôi" />
      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <Card>
          <CardHeader>
            <CardTitle>
              <IconTile icon={UserRound} tone="teal" size="sm" /> Thông tin của bạn
            </CardTitle>
          </CardHeader>
          <div className="px-5 pb-5 pt-3">
            <MyProfileForm fullName={user.fullName} phone={me?.phone ?? null} email={user.email} />
          </div>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>
              <IconTile icon={Building2} tone="sky" size="sm" /> Công việc
            </CardTitle>
          </CardHeader>
          <dl className="grid gap-3 px-5 pb-5 pt-3 text-[15px]">
            {work.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4">
                <dt className="text-muted-foreground-subtle">{label}</dt>
                <dd className="text-right font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="border-t border-border px-5 py-4 text-[14px] text-muted-foreground-subtle">Vai trò và khu trọ do chủ trọ quyết định. Cần đổi thì nhắn chủ trọ.</p>
        </Card>
      </div>
    </>
  );
}
