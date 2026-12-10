import { Wrench } from "lucide-react";
import { formatRelative, MAINTENANCE_CATEGORY_LABEL, MAINTENANCE_STATUS } from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { Stagger } from "@/components/motion/stagger";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { CreateMaintenanceRequestDialog } from "@/components/forms/operations-forms";
import { PortalTitle } from "@/components/portal/portal-ui";
import { CategoryTile } from "@/components/portal/category-tile";
import { tenantContext } from "@/lib/page";

export const metadata = { title: "Sửa chữa" };

export default async function PortalMaintenancePage() {
  const { user, ds } = await tenantContext();
  const [requests, home] = await Promise.all([ds.listTenantMaintenance(user.id), ds.getTenantHome(user.id)]);
  const createBtn = home?.room ? <CreateMaintenanceRequestDialog rooms={[{ id: home.room.id, label: `Phòng ${home.room.code}` }]} /> : null;
  return (
    <>
      <PortalTitle title="Sửa chữa" icon={Wrench} tone="red" sub={home?.room ? `Phòng ${home.room.code}` : undefined} actions={createBtn} />
      <Card>
        {requests.length === 0 ? (
          <EmptyState icon={Wrench} title="Chưa báo sửa chữa lần nào" action={createBtn} />
        ) : (
          <Stagger as="ul" className="divide-y divide-border">
            {requests.map((m) => (
              <li key={m.id} className="flex items-center gap-3 px-4 py-4 sm:px-5">
                <CategoryTile category={m.category} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[17px] font-semibold">{m.title}</span>
                  <span className="block text-[15px] text-muted-foreground-subtle">
                    {MAINTENANCE_CATEGORY_LABEL[m.category]} · {formatRelative(m.created_at)}
                  </span>
                </span>
                <StatusBadge status={m.status} map={MAINTENANCE_STATUS} />
              </li>
            ))}
          </Stagger>
        )}
      </Card>
    </>
  );
}
