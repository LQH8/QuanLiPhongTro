import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ShieldCheck } from "lucide-react";
import { formatInvoicePeriod } from "@smarthost/shared";
import { InvoiceDetailView } from "@/components/shared/invoice-detail";
import { PaidPreview } from "@/components/portal/paid-preview";
import { InvoiceLiveStatus } from "@/components/portal/invoice-live-status";
import { tenantContext } from "@/lib/page";
import { isDemoMode } from "@/lib/env";
import { ownerAutoMatch } from "@/lib/auto-match";

export default async function PortalInvoiceDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, ds } = await tenantContext();
  const invoice = await ds.getTenantInvoice(user.id, id);
  if (!invoice) notFound();
  const payable = invoice.outstandingAmount > 0 && Boolean(invoice.bankAccount);
  const autoMatch = await ownerAutoMatch(invoice.owner_id);
  return (
    <>
      <Link href="/portal/invoices" className="mb-3 inline-flex min-h-11 items-center gap-1 rounded-lg pr-2 text-[15px] font-semibold text-secondary hover:text-secondary-hover">
        <ChevronLeft className="size-5" aria-hidden /> Hóa đơn
      </Link>
      {/* Realtime (supabase mode): flips to "Đã thanh toán" + toast when the bank payment is matched; no-op in demo */}
      <InvoiceLiveStatus invoiceId={invoice.id} status={invoice.status} paidAmount={invoice.paid_amount} mode={isDemoMode() ? "demo" : "supabase"} />
      <div id="pay" className="scroll-mt-28">
        <InvoiceDetailView invoice={invoice} autoMatch={autoMatch} />
      </div>
      {payable ? (
        <section aria-label="Sau khi chuyển khoản" className="mt-5 grid gap-3 rounded-3xl border border-info/25 bg-info-soft p-5 sm:grid-cols-[1fr_auto] sm:items-center">
          <p className="flex items-start gap-3 text-[15px] text-info-strong">
            <ShieldCheck className="mt-0.5 size-5 shrink-0" aria-hidden />
            <span>
              <span className="block font-bold">{autoMatch ? "Không cần gửi ảnh chuyển khoản" : "Nhớ báo chủ nhà sau khi chuyển"}</span>
              {autoMatch
                ? "Ngân hàng báo về là hóa đơn tự chuyển sang “Đã thanh toán”, thường trong vài giây."
                : "Chủ nhà kiểm tra tài khoản rồi xác nhận, khi đó hóa đơn chuyển sang “Đã thanh toán”."}
            </span>
          </p>
          {isDemoMode() ? (
            <div className="sm:w-72">
              <PaidPreview amount={invoice.outstandingAmount} period={formatInvoicePeriod(invoice).toLocaleLowerCase("vi-VN")} />
            </div>
          ) : null}
        </section>
      ) : null}
    </>
  );
}
