"use client";

import { MessageSquareText } from "lucide-react";
import { toast } from "sonner";
import { formatDate, formatPeriod, formatVND } from "@smarthost/shared";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface ReminderInput {
  tenantName: string;
  roomCode: string;
  period: string;
  invoiceNo: string;
  amount: number;
  dueDate: string | null;
  paymentCode: string;
  daysLate: number;
}

/** Plain-text payment reminder the owner pastes into Zalo / SMS (no backend call, nothing is sent by Homi). */
export function reminderText(r: ReminderInput): string {
  const due = r.dueDate ? `, hạn đóng ${formatDate(r.dueDate)}${r.daysLate > 0 ? ` (đã quá hạn ${r.daysLate} ngày)` : ""}` : "";
  return (
    `Chào anh/chị ${r.tenantName}, nhắc phòng ${r.roomCode}: hóa đơn ${formatPeriod(r.period).toLowerCase()} (số ${r.invoiceNo}) ` +
    `còn ${formatVND(r.amount)}${due}. Khi chuyển khoản, anh/chị ghi nội dung: ${r.paymentCode}. Cảm ơn anh/chị!`
  );
}

/** "Nhắc": copies a prefilled reminder to the clipboard and confirms with a toast (with "Mở Zalo" when the phone is known). */
export function RemindButton({ className, phone, ...input }: ReminderInput & { phone?: string | null; className?: string }) {
  async function copy() {
    const text = reminderText(input);
    const digits = phone?.replace(/\D/g, "");
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Đã chép tin nhắn nhắc tiền — dán vào Zalo", {
        description: text,
        action: digits ? { label: "Mở Zalo", onClick: () => window.open(`https://zalo.me/${digits}`, "_blank", "noopener,noreferrer") } : undefined,
      });
    } catch {
      // Clipboard blocked (permissions / insecure context): show the text so it can be copied by hand.
      toast.error("Không chép tự động được — bôi đen và chép tin nhắn này", { description: text, duration: 15_000 });
    }
  }
  return (
    <Button type="button" variant="outline" tone="warning" size="sm" onClick={copy} className={cn("h-11 sm:h-9", className)} aria-label={`Chép tin nhắn nhắc tiền cho ${input.tenantName}, phòng ${input.roomCode}`}>
      <MessageSquareText aria-hidden className="text-secondary" /> Nhắc
    </Button>
  );
}
