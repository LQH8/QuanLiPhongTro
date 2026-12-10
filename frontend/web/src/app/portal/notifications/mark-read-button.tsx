"use client";

import { useTransition } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toastResult } from "@/components/forms/use-action-form";
import { markNotificationReadAction } from "@/lib/server/portal-actions";

export function MarkReadButton({ notificationId }: { notificationId: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="soft"
      size="md"
      className="ml-auto h-11 sm:h-11"
      loading={pending}
      onClick={() => start(async () => void toastResult(await markNotificationReadAction({ notificationId }), "Đã đánh dấu đã đọc"))}
    >
      {pending ? null : <Check aria-hidden />}
      Đã đọc
    </Button>
  );
}
