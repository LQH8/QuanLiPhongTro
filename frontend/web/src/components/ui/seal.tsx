import * as React from "react";
import { CircleCheck } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Verified badge — a small "✓" pill for facts the SYSTEM verified itself (bank-matched payment, verified landlord,
 * active signed contract). Never for anything a person typed in.
 * (`Seal` keeps its old props so existing call sites compile: `ring` + `center` become the pill text.)
 */
const TONE = {
  success: "border-success/35 bg-success-soft text-success-strong",
  info: "border-info/30 bg-info-soft text-info-strong",
  brand: "border-brand/30 bg-brand-soft text-brand-strong",
  primary: "border-primary/20 bg-primary-soft text-primary",
} as const;

function sentence(text: string) {
  const lower = text.toLocaleLowerCase("vi-VN");
  return lower.charAt(0).toLocaleUpperCase("vi-VN") + lower.slice(1);
}

export function VerifiedBadge({
  children,
  label,
  tone = "success",
  shine = true,
  className,
}: {
  children: React.ReactNode;
  /** full accessible sentence */
  label?: string;
  tone?: keyof typeof TONE;
  /** soft shine sweeps across every few seconds (system-verified facts only: bank match, verified landlord) */
  shine?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[13px] font-semibold", TONE[tone], shine && "shine", className)}
      {...(label ? { role: "img", "aria-label": label } : {})}
    >
      <CircleCheck className="size-4 shrink-0" aria-hidden />
      <span aria-hidden={label ? true : undefined}>{children}</span>
    </span>
  );
}

/** @deprecated use VerifiedBadge. Renders the same pill. `placement="corner"` pins it to the card's top-right. */
export function Seal({
  ring,
  center,
  label,
  tone = "success",
  placement = "inline",
  className,
}: {
  ring: string;
  center?: string;
  label: string;
  tone?: keyof typeof TONE;
  size?: number;
  placement?: "inline" | "corner";
  className?: string;
}) {
  return (
    <VerifiedBadge label={label} tone={tone} className={cn(placement === "corner" && "absolute right-4 top-4 z-10", className)}>
      {sentence(ring)}
      {center ? ` ${center}` : ""}
    </VerifiedBadge>
  );
}

/** Small text marker for bank-matched rows. */
export function MatchedMarker({ className }: { className?: string }) {
  return (
    <span className={cn("shine inline-flex items-center gap-1 rounded-full bg-info-soft px-2 py-0.5 text-[13px] font-semibold text-info-strong", className)}>
      <CircleCheck className="size-3.5" aria-hidden /> Đã xác minh ngân hàng
    </span>
  );
}
