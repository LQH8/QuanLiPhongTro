"use client";

import { useState, useTransition } from "react";
import { CircleCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toastResult } from "@/components/forms/use-action-form";
import { safeAction } from "@/lib/safe-action";
import { requestPlanChangeAction } from "@/lib/server/owner-actions";

export function PlanRequestButton({ planCode, planName }: { planCode: string; planName: string }) {
  const [sent, setSent] = useState(false);
  const [pending, start] = useTransition();
  if (sent) {
    return (
      <p role="status" className="flex min-h-11 items-center gap-2 text-[15px] font-semibold text-success-strong">
        <CircleCheck className="size-4 shrink-0" aria-hidden /> Đã gửi yêu cầu, chờ Homi liên hệ
      </p>
    );
  }
  return (
    <Button
      variant="secondary"
      className="w-full"
      loading={pending}
      aria-label={`Yêu cầu đổi sang gói ${planName}`}
      onClick={() => start(async () => setSent(toastResult(await safeAction(requestPlanChangeAction({ planCode })), `Đã gửi yêu cầu đổi sang gói ${planName}`)))}
    >
      Yêu cầu đổi gói
    </Button>
  );
}
