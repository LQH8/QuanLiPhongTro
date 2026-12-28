"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, Radio } from "lucide-react";
import { formatVND } from "@smarthost/shared";
import type { DataMode, InvoiceStatus } from "@smarthost/types";
import { useInvoiceStatus, type InvoiceStatusSource } from "./use-invoice-status";

/**
 * Portal invoice detail: listens for the bank → webhook → "Đã thanh toán" flip and refreshes the page data when it
 * happens (the server view re-renders with the payment). Read-only — the page never confirms a payment itself.
 */
export function InvoiceLiveStatus({
  invoiceId,
  status,
  paidAmount,
  mode,
  source,
}: {
  invoiceId: string;
  status: InvoiceStatus;
  paidAmount: number;
  mode: DataMode;
  source?: InvoiceStatusSource;
}) {
  const router = useRouter();
  const [justPaid, setJustPaid] = React.useState(false);
  const live = useInvoiceStatus({
    invoiceId,
    initialStatus: status,
    initialPaidAmount: paidAmount,
    mode,
    source,
    onPaid: (c) => {
      setJustPaid(true);
      toast.success(`Đã nhận ${formatVND(c.paidAmount)} — hóa đơn đã thanh toán`);
      router.refresh();
    },
  });

  // part of the money arrived, or the due date passed: the server view (amount left, VietQR) must follow, or a second
  // scan of the old code would pay too much
  const changed = live.status !== "paid" && (live.paidAmount !== paidAmount || live.status !== status);
  React.useEffect(() => {
    if (changed) router.refresh();
  }, [changed, live.paidAmount, live.status, router]);

  if (justPaid || (live.status === "paid" && status !== "paid")) {
    return (
      <p role="status" className="mb-4 flex items-center gap-2.5 rounded-2xl border border-success/30 bg-success-soft px-4 py-3 text-[15px] font-semibold text-success-strong">
        <CheckCircle2 className="size-5 shrink-0" aria-hidden />
        Đã thanh toán · ngân hàng vừa báo về
      </p>
    );
  }
  if (!live.live) return null;
  return (
    <p role="status" className="mb-4 flex items-center gap-2 text-[14px] text-muted-foreground-subtle">
      <Radio className="size-4 shrink-0 text-info-strong" aria-hidden />
      Trang tự cập nhật khi ngân hàng báo về — không cần tải lại.
    </p>
  );
}
