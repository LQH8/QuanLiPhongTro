import { UserRound } from "lucide-react";
import { ROLE_LABEL } from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { Stagger } from "@/components/motion/stagger";
import { AdminTitle } from "@/components/admin/admin-ui";
import { OwnersTable } from "../owners-table";
import { adminContext } from "@/lib/page";

export const metadata = { title: "Tài khoản" };

export default async function AdminAccountsPage() {
  const { ds } = await adminContext();
  const owners = await ds.listOwners();
  return (
    <>
      <AdminTitle title="Tài khoản" icon={UserRound} sub={`${owners.length} tài khoản chủ nhà`} />
      <Stagger as="ul" tight className="mb-4 flex flex-wrap gap-2" aria-label="Vai trò trên nền tảng">
        {Object.values(ROLE_LABEL).map((v) => (
          <li key={v} className="rounded-full border border-border bg-surface px-3 py-1.5 text-[15px] font-medium">{v}</li>
        ))}
      </Stagger>
      <Card>
        <OwnersTable owners={owners} />
      </Card>
    </>
  );
}
