import { Building2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { AdminTitle } from "@/components/admin/admin-ui";
import { OwnersTable } from "../owners-table";
import { adminContext } from "@/lib/page";

export const metadata = { title: "Chủ nhà" };

export default async function AdminOwnersPage() {
  const { ds } = await adminContext();
  const owners = await ds.listOwners();
  return (
    <>
      <AdminTitle title="Chủ nhà" icon={Building2} sub={`${owners.length} chủ nhà`} />
      <Card>
        <OwnersTable owners={owners} />
      </Card>
    </>
  );
}
