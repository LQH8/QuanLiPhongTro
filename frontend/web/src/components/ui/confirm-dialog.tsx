"use client";

import * as React from "react";
import { TriangleAlert } from "lucide-react";
import { Button } from "./button";
import { Dialog, DialogContent } from "./dialog";
import { Textarea } from "./input";

/**
 * Confirmation before an irreversible / sensitive action (Hủy hóa đơn, Chấm dứt hợp đồng, Đảo giao dịch, Khóa tài khoản).
 * With `reasonLabel`, a reason (≥ `minReason` chars) is required and passed to onConfirm.
 */
export function ConfirmDialog({
  trigger,
  title,
  description,
  confirmLabel = "Xác nhận",
  tone = "danger",
  reasonLabel,
  minReason = 5,
  onConfirm,
  open: openProp,
  onOpenChange,
}: {
  trigger?: React.ReactNode;
  title: string;
  description?: string;
  confirmLabel?: string;
  tone?: "danger" | "primary";
  reasonLabel?: string;
  minReason?: number;
  /** return false (or throw) to keep the dialog open */
  onConfirm: (reason: string) => void | boolean | Promise<void | boolean>;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [inner, setInner] = React.useState(false);
  const open = openProp ?? inner;
  const setOpen = onOpenChange ?? setInner;
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const id = React.useId();
  const needReason = !!reasonLabel;
  const valid = !needReason || reason.trim().length >= minReason;

  async function confirm() {
    if (!valid || busy) return;
    setBusy(true);
    try {
      const ok = await onConfirm(reason.trim());
      if (ok !== false) {
        setOpen(false);
        setReason("");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => (busy ? null : setOpen(o))}>
      {trigger ? <span onClickCapture={() => setOpen(true)}>{trigger}</span> : null}
      <DialogContent title={title} size="sm">
        <div className="flex gap-4">
          <span className={tone === "danger" ? "grid size-12 shrink-0 place-items-center rounded-2xl bg-danger-soft text-danger-strong" : "grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand-strong"}>
            <TriangleAlert className="size-6" aria-hidden />
          </span>
          {description ? <p className="text-[15px] text-muted-foreground-subtle">{description}</p> : null}
        </div>
        {needReason ? (
          <div className="mt-5">
            <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-foreground">
              {reasonLabel} <span className="text-danger-strong">*</span>
            </label>
            <Textarea id={id} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Ghi rõ lý do để lưu vào lịch sử" aria-invalid={reason.length > 0 && !valid} />
            <p className="mt-1 text-[13px] text-muted-foreground">Ít nhất {minReason} ký tự. Lý do được lưu vào nhật ký.</p>
          </div>
        ) : null}
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>
            Quay lại
          </Button>
          <Button variant={tone === "danger" ? "destructive" : "primary"} onClick={() => void confirm()} disabled={!valid} loading={busy}>
            {confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
