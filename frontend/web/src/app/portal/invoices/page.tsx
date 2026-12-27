import Link from "next/link";
import { ChevronRight, QrCode, ReceiptText } from "lucide-react";
import { displayInvoiceStatus, formatDate, formatInvoicePeriod, formatVND, INVOICE_STATUS } from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { Stagger } from "@/components/motion/stagger";
import { IconTile } from "@/components/ui/icon-tile";
import { AnimatedStatusBadge } from "@/components/motion/animated-status-badge";
import { EmptyState } from "@/components/ui/states";
import { PortalTitle, SectionTitle } from "@/components/portal/portal-ui";
import { tenantContext } from "@/lib/page";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

export const metadata = { title: "Hóa đơn" };

export default async function PortalInvoicesPage() {
  const { user, ds } = await tenantContext();
  const invoices = await ds.listTenantInvoices(user.id);
  const unpaid = invoices.filter((i) => i.outstandingAmount > 0 && i.status !== "void");
  const rest = invoices.filter((i) => !unpaid.includes(i));
  const owed = unpaid.reduce((s, i) => s + i.outstandingAmount, 0);
  return (
    <>
      <PortalTitle
        title="Hóa đơn"
        icon={ReceiptText}
        tone="teal"
        sub={invoices.length ? (owed ? `Còn ${formatVND(owed)} cần thanh toán` : "Bạn đã đóng đủ mọi hóa đơn") : undefined}
      />
      {invoices.length === 0 ? (
        <Card>
          <EmptyState icon={ReceiptText} title="Chưa có hóa đơn" description="Hóa đơn tiền phòng hằng tháng sẽ hiện ở đây." />
        </Card>
      ) : (
        <div className="space-y-6">
          {unpaid.length ? (
            <section>
              <SectionTitle>Cần thanh toán</SectionTitle>
              <Stagger as="ul" className="grid gap-3 md:grid-cols-2">
                {unpaid.map((i) => {
                  // Effective status: past due = "Quá hạn" even before the nightly overdue job flips the row.
                  const shown = displayInvoiceStatus(i);
                  const late = shown.status === "overdue";
                  return (
                  <li key={i.id}>
                    <Link
                      href={`/portal/invoices/${i.id}`}
                      className={cn(
                        "motion-press motion-lift flex h-full flex-col gap-4 rounded-3xl border bg-surface p-5 shadow-card",
                        late ? "border-danger/35" : "border-brand/30",
                      )}
                    >
                      <span className="flex items-center justify-between gap-3">
                        <span className="text-[17px] font-bold">{formatInvoicePeriod(i)}</span>
                        <AnimatedStatusBadge status={shown.status} map={INVOICE_STATUS} />
                      </span>
                      <span>
                        <span className="block font-display text-[30px] font-extrabold leading-none tabular-nums text-primary">{formatVND(i.outstandingAmount)}</span>
                        {i.due_date ? <span className={cn("mt-1.5 block text-[15px]", late ? "font-semibold text-danger-strong" : "text-muted-foreground-subtle")}>Hạn {formatDate(i.due_date)}{late ? ` · quá hạn ${shown.overdueDays} ngày` : ""}</span> : null}
                      </span>
                      <span className={cn(buttonVariants({ variant: "accent", size: "lg" }), "w-full [&_svg]:size-5")}>
                        <QrCode className="size-5" aria-hidden /> Thanh toán bằng QR
                      </span>
                    </Link>
                  </li>
                  );
                })}
              </Stagger>
            </section>
          ) : null}
          {rest.length ? (
            <section>
              <SectionTitle>{unpaid.length ? "Đã xong" : "Tất cả hóa đơn"}</SectionTitle>
              <Card>
                <Stagger as="ul" className="divide-y divide-border">
                  {rest.map((i) => (
                    <li key={i.id}>
                      <Link href={`/portal/invoices/${i.id}`} className="group flex items-center gap-3 px-4 py-4 transition-colors hover:bg-surface-muted/60 sm:px-5">
                        <IconTile icon={ReceiptText} tone={i.status === "void" ? "gray" : "green"} />
                        <span className="min-w-0 flex-1">
                          <span className="block whitespace-nowrap text-[17px] font-semibold">{formatInvoicePeriod(i)}</span>
                          <span className="block text-[15px] text-muted-foreground-subtle">{i.invoice_no}</span>
                        </span>
                        <span className="flex shrink-0 flex-col items-end gap-1">
                          <span className="text-[17px] font-semibold tabular-nums">{formatVND(i.total_amount)}</span>
                          <AnimatedStatusBadge status={displayInvoiceStatus(i).status} map={INVOICE_STATUS} />
                        </span>
                        <ChevronRight className="hidden size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 sm:block" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </Stagger>
              </Card>
            </section>
          ) : null}
        </div>
      )}
    </>
  );
}
