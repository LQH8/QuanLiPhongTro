import { IdCard, ShieldCheck, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * CCCD preview for owner screens. Homi never stores the full ID number (only an HMAC hash + last 4 digits) and the
 * photo lives in a private bucket — so this card shows ONLY the last 4 digits over a blurred, decorative card face,
 * plus whether the tenant has given consent (id_consent_at). It never loads the real photo.
 */
export function IdCardPreview({ last4, consentAt, className }: { last4: string | null; consentAt: string | null; className?: string }) {
  if (!last4) {
    return (
      <span className={cn("inline-flex items-center gap-1.5 text-[13px] text-muted-foreground", className)}>
        <IdCard className="size-4" aria-hidden /> Chưa có CCCD
      </span>
    );
  }
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span className="relative inline-flex h-9 w-14 shrink-0 overflow-hidden rounded-md border border-border bg-info-soft" aria-hidden>
        {/* blurred, decorative card face: no real data */}
        <span className="absolute inset-0 blur-[2px]">
          <span className="absolute left-1 top-1.5 h-5 w-4 rounded-sm bg-info/30" />
          <span className="absolute left-6 top-2 h-1 w-6 rounded-full bg-info/40" />
          <span className="absolute left-6 top-4 h-1 w-5 rounded-full bg-info/30" />
          <span className="absolute left-6 top-6 h-1 w-4 rounded-full bg-info/30" />
        </span>
      </span>
      <span className="leading-tight">
        <span className="block text-[13px] font-semibold tabular-nums text-foreground">
          CCCD •••• {last4}
          <span className="sr-only"> (chỉ hiện 4 số cuối)</span>
        </span>
        {consentAt ? (
          <span className="inline-flex items-center gap-1 text-[12px] font-medium text-success-strong">
            <ShieldCheck className="size-3.5" aria-hidden /> Đã đồng ý lưu
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-[12px] font-medium text-warning-strong">
            <ShieldAlert className="size-3.5" aria-hidden /> Chưa có đồng ý
          </span>
        )}
      </span>
    </span>
  );
}
