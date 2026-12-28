"use client";

import { useState, useTransition } from "react";
import { ClipboardCheck, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import type { UtilityType } from "@smarthost/types";
import { formatNumber, UTILITY_LABEL } from "@smarthost/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/input";
import { MeterIcon } from "@/components/forms/billing-forms";
import { toastResult } from "@/components/forms/use-action-form";
import { safeAction } from "@/lib/safe-action";
import { confirmReadingsAction } from "@/lib/server/owner-actions";

export interface WaitingReading {
  id: string;
  roomCode: string;
  building: string;
  type: UtilityType;
  previousValue: number;
  currentValue: number;
  usage: number;
  updatedAt: string;
  /** unusual usage: starts unticked so it is looked at first */
  warning: string | null;
}

/** Most readings one press may approve (server limit too). */
const BATCH = 500;

/** Owner / manager checks what staff recorded before it is billed. */
export function ConfirmReadingsDialog({ items, periodLabel }: { items: WaitingReading[]; periodLabel: string }) {
  const [open, setOpen] = useState(false);
  // ids whose tick differs from the default, so rows added by a refresh get their own default
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(new Set());
  const [pending, start] = useTransition();
  const shown = items.slice(0, BATCH);
  const ticked = (i: WaitingReading) => (i.warning === null) !== flipped.has(i.id);
  const chosen = shown.filter(ticked);
  const odd = shown.filter((i) => i.warning).length;
  const flip = (id: string) =>
    setFlipped((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const approve = () =>
    start(async () => {
      // newest version among the rows on screen: anything staff change after this is not approved unseen
      // (compared as text: the database sends microseconds, which Date would cut off)
      const seenAt = shown.reduce((m, i) => (i.updatedAt > m ? i.updatedAt : m), "");
      const r = await safeAction(confirmReadingsAction({ readingIds: chosen.map((i) => i.id), seenAt }));
      if (r.ok && r.data.confirmed === 0) {
        toast.warning("Các chỉ số này vừa được sửa hoặc đã duyệt. Tải lại trang để xem số mới.");
        return;
      }
      if (!toastResult(r, r.ok ? `Đã duyệt ${r.data.confirmed} chỉ số${r.data.changed ? `, ${r.data.changed} chỉ số vừa được sửa nên chưa duyệt` : ""}` : "")) return;
      setFlipped(new Set());
      setOpen(false);
    });
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <ClipboardCheck /> Xem và duyệt
      </Button>
      <Dialog open={open} onOpenChange={(o) => (pending ? null : setOpen(o))}>
        <DialogContent
          title={`Duyệt chỉ số ${periodLabel.toLowerCase()}`}
          description={odd ? `${odd} chỉ số dùng khác thường chưa được chọn sẵn. Kiểm tra lại đồng hồ trước khi duyệt.` : "Bỏ chọn chỉ số nào bạn muốn kiểm tra lại."}
        >
          <ul className="divide-y divide-border" aria-label="Chỉ số chờ duyệt">
            {shown.map((i) => (
              <li key={i.id}>
                <label className="flex min-h-14 cursor-pointer items-start gap-3 py-3">
                  <Checkbox className="mt-1" checked={ticked(i)} onChange={() => flip(i.id)} disabled={pending} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 font-semibold">
                      Phòng {i.roomCode}
                      <span className="inline-flex items-center gap-1 text-[14px] font-medium">
                        <MeterIcon type={i.type} /> {UTILITY_LABEL[i.type].label}
                      </span>
                    </span>
                    <span className="block text-[13px] text-muted-foreground-subtle">{i.building}</span>
                    {i.warning ? (
                      <span className="mt-0.5 flex items-start gap-1 text-[13px] font-semibold text-warning-strong">
                        <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
                        {i.warning}
                      </span>
                    ) : null}
                  </span>
                  <span className="shrink-0 text-right tabular-nums">
                    <span className="block font-bold">
                      {formatNumber(i.usage)} {UTILITY_LABEL[i.type].unit}
                    </span>
                    <span className="block text-[13px] text-muted-foreground-subtle">
                      {formatNumber(i.previousValue)} đến {formatNumber(i.currentValue)}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>
              Để sau
            </Button>
            <Button onClick={approve} disabled={!chosen.length} loading={pending}>
              Duyệt {chosen.length} chỉ số
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
