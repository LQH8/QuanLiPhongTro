import { Banknote, Landmark, Wallet } from "lucide-react";
import { formatDateTime, formatVND, PAYMENT_METHOD_LABEL } from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { Stagger } from "@/components/motion/stagger";
import { IconTile } from "@/components/ui/icon-tile";
import { VerifiedBadge } from "@/components/ui/seal";
import { EmptyState } from "@/components/ui/states";
import { PortalTitle } from "@/components/portal/portal-ui";
import { tenantContext } from "@/lib/page";
import { isBankMatched } from "@/lib/payments";

export const metadata = { title: "Lịch sử trả tiền" };

export default async function PortalPaymentsPage() {
  const { user, ds } = await tenantContext();
  const payments = await ds.listTenantPayments(user.id);
  return (
    <>
      <PortalTitle title="Lịch sử trả tiền" icon={Wallet} tone="green" />
      <Card>
        {payments.length === 0 ? (
          <EmptyState icon={Wallet} title="Chưa có giao dịch" />
        ) : (
          <Stagger as="ul" className="divide-y divide-border">
            {payments.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-4 py-4 sm:px-5">
                <IconTile icon={p.method === "cash" ? Banknote : Landmark} tone="green" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[17px] font-semibold">{PAYMENT_METHOD_LABEL[p.method]}</span>
                  <span className="block text-[15px] text-muted-foreground-subtle">
                    {formatDateTime(p.paid_at)} · {p.invoiceNo}
                  </span>
                  {isBankMatched(p) ? <VerifiedBadge className="mt-1.5">Đã khớp ngân hàng</VerifiedBadge> : null}
                </span>
                <span className="shrink-0 whitespace-nowrap text-[17px] font-semibold tabular-nums text-success-strong">{formatVND(p.amount)}</span>
              </li>
            ))}
          </Stagger>
        )}
      </Card>
    </>
  );
}
