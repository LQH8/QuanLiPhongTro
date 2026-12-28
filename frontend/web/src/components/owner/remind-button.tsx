"use client";

import { MessageSquareText } from "lucide-react";
import { toast } from "sonner";
import { buildPaymentReminder, type PaymentReminderInput } from "@smarthost/shared";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * "Nhắc": copies a prefilled reminder (buildPaymentReminder, @smarthost/shared) to the clipboard and confirms with a
 * toast — with "Mở Zalo" when the phone is known. Nothing is sent by Homi.
 */
export function RemindButton({ className, phone, ...input }: PaymentReminderInput & { phone?: string | null; className?: string }) {
  async function copy() {
    const text = buildPaymentReminder(input);
    const digits = phone?.replace(/\D/g, "");
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Đã sao chép tin nhắn nhắc tiền — dán vào Zalo", {
        description: <span className="whitespace-pre-line">{text}</span>,
        action: digits ? { label: "Mở Zalo", onClick: () => window.open(`https://zalo.me/${digits}`, "_blank", "noopener,noreferrer") } : undefined,
      });
    } catch {
      // Clipboard blocked (permissions / insecure context): show the text so it can be copied by hand.
      toast.error("Không sao chép tự động được — bôi đen và chép tin nhắn này", {
        description: <span className="whitespace-pre-line select-all">{text}</span>,
        duration: 15_000,
      });
    }
  }
  return (
    <Button
      type="button"
      variant="outline"
      tone="warning"
      size="sm"
      onClick={copy}
      className={cn("h-11 sm:h-9", className)}
      aria-label={`Nhắc tiền: sao chép tin nhắn cho ${input.tenantName}, phòng ${input.roomCode}`}
    >
      <MessageSquareText aria-hidden className="text-secondary" /> Nhắc
    </Button>
  );
}
