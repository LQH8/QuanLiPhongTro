import { IdCard, ShieldAlert, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/**
 * CCCD state for owner screens, as plain chips. Homi never stores the full ID number (only an HMAC hash + last 4
 * digits) and any photo lives in a private bucket — so this shows ONLY "CCCD •••• 1234" plus whether the tenant has
 * given consent (id_consent_at). No image or image-like thumbnail (a blurred fake card read as a broken photo).
 */
export function IdCardPreview({ last4, consentAt, className }: { last4: string | null; consentAt: string | null; className?: string }) {
  if (!last4) {
    return (
      <Badge tone="neutral" className={className}>
        <IdCard className="size-3.5 shrink-0" aria-hidden /> Chưa có CCCD
      </Badge>
    );
  }
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-1.5", className)}>
      <Badge tone="info" className="tabular-nums">
        <IdCard className="size-3.5 shrink-0" aria-hidden />
        Đã lưu CCCD •••• {last4}
        <span className="sr-only"> (chỉ hiện 4 số cuối)</span>
      </Badge>
      {consentAt ? (
        <Badge tone="success">
          <ShieldCheck className="size-3.5 shrink-0" aria-hidden /> Đã đồng ý lưu
        </Badge>
      ) : (
        <Badge tone="warning">
          <ShieldAlert className="size-3.5 shrink-0" aria-hidden /> Chưa có đồng ý
        </Badge>
      )}
    </span>
  );
}
