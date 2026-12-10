import Link from "next/link";
import { ChevronRight, ReceiptText } from "lucide-react";
import { formatDate, formatPeriod, formatVND, INVOICE_STATUS } from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { Stagger } from "@/components/motion/stagger";
import { IconTile } from "@/components/ui/icon-tile";
import { AnimatedStatusBadge } from "@/components/motion/animated-status-badge";
import { EmptyState } from "@/components/ui/states";
import { PortalTitle } from "@/components/portal/portal-ui";
import { tenantContext } from "@/lib/page";

export const metadata = { title: "Hóa đơn" };

export default async function PortalInvoicesPage() {
  const { user, ds } = await tenantContext();
  const invoices = await ds.listTenantInvoices(user.id);
  return (
    <>
      <PortalTitle title="Hóa đơn" icon={ReceiptText} tone="blue" />
      <Card>
        {invoices.length === 0 ? (
          <EmptyState icon={ReceiptText} title="Chưa có hóa đơn" />
        ) : (
          <Stagger as="ul" className="divide-y divide-border">
            {invoices.map((i) => (
              <li key={i.id}>
                <Link href={`/portal/invoices/${i.id}`} className="flex items-center gap-3 px-4 py-4 transition-colors hover:bg-surface-muted/60 sm:px-5">
                  <IconTile icon={ReceiptText} tone={i.outstandingAmount ? "blue" : "green"} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[17px] font-semibold">{formatPeriod(i.period)}</span>
                    <span className="block text-[15px] text-muted-foreground-subtle">
                      {i.outstandingAmount && i.due_date ? `Hạn ${formatDate(i.due_date)}` : i.invoice_no}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-[17px] font-semibold tabular-nums">{formatVND(i.outstandingAmount || i.total_amount)}</span>
                    <AnimatedStatusBadge status={i.status} map={INVOICE_STATUS} />
                  </span>
                  <ChevronRight className="hidden size-5 shrink-0 text-muted-foreground sm:block" aria-hidden />
                </Link>
              </li>
            ))}
          </Stagger>
        )}
      </Card>
    </>
  );
}
