import { Building2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";
import { AdminTitle } from "@/components/admin/admin-ui";
import { OwnersTable } from "../owners-table";
import { adminContext } from "@/lib/page";

export const metadata = { title: "Chủ nhà" };

export default async function AdminOwnersPage() {
  const { ds } = await adminContext();
  const [owners, allPlans] = await Promise.all([ds.listOwners(), ds.listSubscriptionPlans()]);
  const plans = allPlans.map((p) => ({ id: p.id, name: p.name, priceMonthlyAmount: p.price_monthly_amount }));
  const verified = owners.filter((o) => o.verificationStatus === "approved").length;
  const withPlan = owners.filter((o) => o.planCode).length;
  return (
    <>
      <AdminTitle title="Chủ nhà" icon={Building2} tone="navy" sub={`${owners.length} chủ nhà · ${verified} đã xác minh · ${withPlan} đang có gói`} />
      <Card>
        {owners.length === 0 ? <EmptyState icon={Building2} title="Chưa có chủ nhà" description="Chủ nhà đăng ký sẽ hiện ở đây." /> : <OwnersTable owners={owners} withActions plans={plans} />}
      </Card>
    </>
  );
}
