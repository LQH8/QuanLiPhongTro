"use client";

import { useState, useTransition } from "react";
import { Eye, FileText, Lock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { toastResult } from "@/components/forms/use-action-form";
import { safeAction } from "@/lib/safe-action";
import { openVerificationDocumentAction } from "@/lib/server/owner-actions";

/**
 * Verification documents are never shown inline: each one opens only on an explicit "Xem" click, through a 60-second
 * signed URL created server-side (owner of the request or platform admin). No file names are shown.
 */
export function VerificationDocs({ verificationId, count }: { verificationId: string; count: number }) {
  const [busy, setBusy] = useState<number | null>(null);
  const [, start] = useTransition();

  if (count === 0) return <p className="text-[15px] text-muted-foreground-subtle">Chưa có giấy tờ.</p>;

  const open = (index: number) =>
    start(async () => {
      setBusy(index);
      try {
        const r = await safeAction(openVerificationDocumentAction({ verificationId, index }));
        if (!r.ok) {
          toastResult(r, "");
          return;
        }
        if (r.data.sample || !r.data.url) {
          toast.info("Bản demo không có tệp thật để xem.");
          return;
        }
        window.open(r.data.url, "_blank", "noopener,noreferrer");
      } finally {
        setBusy(null);
      }
    });

  return (
    <div>
      <ul className="flex flex-wrap gap-2" aria-label="Giấy tờ xác minh">
        {Array.from({ length: count }, (_, i) => (
          <li key={i}>
            <Button type="button" variant="secondary" loading={busy === i} disabled={busy !== null} onClick={() => open(i)}>
              <FileText aria-hidden /> Giấy tờ {i + 1}
              <Eye aria-hidden />
              <span className="sr-only">— xem (mở tab mới, liên kết hết hạn sau 1 phút)</span>
            </Button>
          </li>
        ))}
      </ul>
      <p className="mt-2 flex items-center gap-1.5 text-[13px] text-muted-foreground-subtle">
        <Lock className="size-3.5" aria-hidden /> Lưu kín · mỗi lần xem tạo liên kết tạm 1 phút
      </p>
    </div>
  );
}
