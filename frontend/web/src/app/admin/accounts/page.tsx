import { ShieldCheck, UserRound, Users, Wrench, Building2, ClipboardList } from "lucide-react";
import { ROLE_LABEL } from "@smarthost/shared";
import type { AppRole } from "@smarthost/types";
import { Card } from "@/components/ui/card";
import { IconTile, type TileTone } from "@/components/ui/icon-tile";
import { Stagger } from "@/components/motion/stagger";
import { AdminTitle } from "@/components/admin/admin-ui";
import { OwnersTable } from "../owners-table";
import { adminContext } from "@/lib/page";

export const metadata = { title: "Tài khoản" };

const ROLE_LOOK: Record<AppRole, { icon: typeof Users; tone: TileTone; note: string }> = {
  SUPER_ADMIN: { icon: ShieldCheck, tone: "navy", note: "Vận hành nền tảng, duyệt hồ sơ" },
  OWNER: { icon: Building2, tone: "teal", note: "Toàn quyền khu trọ của mình" },
  MANAGER: { icon: ClipboardList, tone: "sky", note: "Vận hành hằng ngày theo phân công" },
  STAFF: { icon: Wrench, tone: "amber", note: "Ghi chỉ số, xử lý sửa chữa" },
  TENANT: { icon: UserRound, tone: "green", note: "Xem hóa đơn, trả tiền, báo hỏng" },
};

export default async function AdminAccountsPage() {
  const { ds } = await adminContext();
  const owners = await ds.listOwners();
  return (
    <>
      <AdminTitle title="Tài khoản" icon={UserRound} tone="teal" sub={`${owners.length} tài khoản chủ nhà`} />
      <Stagger as="ul" className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5" aria-label="Vai trò trên nền tảng">
        {(Object.keys(ROLE_LABEL) as AppRole[]).map((role) => {
          const look = ROLE_LOOK[role];
          return (
            <li key={role} className="flex items-start gap-3 rounded-2xl border border-border bg-surface p-4 shadow-card">
              <IconTile icon={look.icon} tone={look.tone} size="sm" />
              <span className="min-w-0">
                <span className="block text-[15px] font-bold">{ROLE_LABEL[role]}</span>
                <span className="block text-[13px] text-muted-foreground-subtle">{look.note}</span>
              </span>
            </li>
          );
        })}
      </Stagger>
      <Card>
        <OwnersTable owners={owners} withActions />
      </Card>
    </>
  );
}
