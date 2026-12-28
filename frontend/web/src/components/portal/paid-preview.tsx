"use client";

import * as React from "react";
import { PartyPopper } from "lucide-react";
import { formatVND } from "@smarthost/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Confetti, SuccessTick, buzz } from "@/components/motion/celebrate";

/**
 * DEMO ONLY — previews the "Đã thanh toán" moment (tick draws, confetti, short vibration) so the flow can be shown
 * without a real bank transfer. It writes NOTHING: the invoice stays unpaid until SePay confirms the money.
 */
export function PaidPreview({ amount, period }: { amount: number; period: string }) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button
        variant="secondary"
        size="lg"
        className="w-full border-dashed"
        onClick={() => {
          setOpen(true);
          buzz([40, 60, 40]);
        }}
      >
        <PartyPopper aria-hidden /> Xem trước màn hình khi tiền về (mẫu)
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Thanh toán thành công" size="sm">
          <div className="relative flex flex-col items-center pb-2 text-center" role="status">
            {open ? <Confetti /> : null}
            <SuccessTick className="size-28" />
            <p className="mt-4 font-display text-[30px] font-extrabold tabular-nums text-success-strong">{formatVND(amount)}</p>
            <p className="mt-1 text-[15px] text-muted-foreground-subtle">Hóa đơn {period} đã được xác nhận tự động.</p>
            <p className="mt-4 rounded-xl bg-warning-soft px-3 py-2 text-[13px] font-semibold text-warning-strong">
              Đây là bản xem thử (dữ liệu mẫu) — hóa đơn chưa thay đổi.
            </p>
            <Button className="mt-5 w-full" size="lg" onClick={() => setOpen(false)}>
              Tuyệt vời
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
