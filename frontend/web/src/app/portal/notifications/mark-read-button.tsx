"use client";

import { useTransition } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toastResult } from "@/components/forms/use-action-form";
import { safeAction } from "@/lib/safe-action";
import { markNotificationReadAction } from "@/lib/server/portal-actions";

/** Title that opens the invoice / contract / repair; opening it also marks the message as read. */
export function NotificationLink({ id, href, read, children }: { id: string; href: string; read: boolean; children: React.ReactNode }) {
  return (
    <Link href={href} className="after:absolute after:inset-0" onClick={() => void (read ? null : safeAction(markNotificationReadAction({ notificationId: id })))}>
      {children}
    </Link>
  );
}

export function MarkReadButton({ notificationId }: { notificationId: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="soft"
      size="md"
      className="relative z-10 ml-auto h-11 sm:h-11"
      loading={pending}
      onClick={() => start(async () => void toastResult(await safeAction(markNotificationReadAction({ notificationId })), "Đã đánh dấu đã đọc"))}
    >
      {pending ? null : <Check aria-hidden />}
      Đã đọc
    </Button>
  );
}
