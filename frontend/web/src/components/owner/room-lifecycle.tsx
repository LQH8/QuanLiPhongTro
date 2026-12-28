"use client";

/**
 * "Xóa phòng / Ngừng sử dụng" — room detail page and the 3D drawer (OWNER/MANAGER only; the DB re-checks).
 * The dialog first asks the server what the room has (contracts, invoices, readings, maintenance):
 *   chưa từng dùng  → Xóa hẳn (dịch vụ, thiết bị, mã QR xóa theo) — or Ngừng sử dụng instead
 *   có lịch sử      → only Ngừng sử dụng (sổ sách giữ nguyên; mở lại được)
 *   đang thuê/cọc   → neither; end the contract first
 * An archived room shows a single "Mở lại phòng" button instead.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Trash2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { toastResult } from "@/components/forms/use-action-form";
import { safeAction } from "@/lib/safe-action";
import { archiveRoomAction, deleteRoomAction, restoreRoomAction, roomLifecycleInfoAction, type RoomLifecycleInfo } from "@/lib/server/room-actions";

export type RoomLifecycleOutcome = "deleted" | "archived" | "restored";

export interface RoomLifecycleProps {
  roomId: string;
  roomCode: string;
  archived: boolean;
  /** default: deleted → back to the room list, otherwise refresh the page */
  onDone?: (outcome: RoomLifecycleOutcome) => void;
  variant?: "secondary" | "outline" | "hero";
  size?: "sm" | "md";
}

function historyLine(h: RoomLifecycleInfo["history"]): string {
  const parts = [
    h.contracts ? `${h.contracts} hợp đồng` : null,
    h.invoices ? `${h.invoices} hóa đơn` : null,
    h.readings ? `${h.readings} lần ghi chỉ số` : null,
    h.maintenance ? `${h.maintenance} yêu cầu sửa chữa` : null,
  ].filter(Boolean);
  return parts.join(", ");
}

export function RoomLifecycleButton({ roomId, roomCode, archived, onDone, variant = "secondary", size = "md" }: RoomLifecycleProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [info, setInfo] = React.useState<RoomLifecycleInfo | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<RoomLifecycleOutcome | null>(null);

  const finish = (outcome: RoomLifecycleOutcome) => {
    setOpen(false);
    if (onDone) onDone(outcome);
    else if (outcome === "deleted") router.push("/dashboard/rooms");
    else router.refresh();
  };

  const run = async (outcome: RoomLifecycleOutcome) => {
    setBusy(outcome);
    const action = outcome === "deleted" ? deleteRoomAction : outcome === "archived" ? archiveRoomAction : restoreRoomAction;
    const r = await safeAction(action({ roomId }));
    setBusy(null);
    const label = outcome === "deleted" ? `Đã xóa phòng ${roomCode}` : outcome === "archived" ? `Phòng ${roomCode} đã ngừng sử dụng` : `Đã mở lại phòng ${roomCode}`;
    if (toastResult(r, label)) finish(outcome);
  };

  if (archived) {
    return (
      <Button variant={variant} size={size} onClick={() => run("restored")} loading={busy === "restored"} loadingText="Đang mở lại…">
        <ArchiveRestore aria-hidden /> Mở lại phòng
      </Button>
    );
  }

  const openDialog = async () => {
    setOpen(true);
    setInfo(null);
    setError(null);
    const r = await safeAction(roomLifecycleInfoAction({ roomId }));
    if (r.ok) setInfo(r.data);
    else setError(r.error.message);
  };

  const history = info ? historyLine(info.history) : "";
  return (
    <>
      <Button variant={variant} size={size} onClick={openDialog}>
        <Trash2 aria-hidden /> Xóa / ngừng sử dụng
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent size="sm" title={`Phòng ${roomCode}: xóa hay ngừng sử dụng?`}>
          <div className="grid gap-4 text-[15px]" aria-live="polite" aria-busy={!info && !error}>
            {error ? (
              <p className="text-danger-strong">{error}</p>
            ) : !info ? (
              <div className="grid gap-2" aria-label="Đang kiểm tra lịch sử phòng">
                <Skeleton className="h-4 w-11/12" />
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="mt-2 h-11 w-full" />
              </div>
            ) : info.inUse ? (
              <>
                <p className="flex gap-2">
                  <TriangleAlert className="mt-0.5 size-5 shrink-0 text-warning-strong" aria-hidden />
                  <span>Phòng đang có người thuê, đã cọc hoặc còn hợp đồng. Kết thúc hợp đồng trước, rồi mới xóa hoặc ngừng sử dụng được.</span>
                </p>
                <Button variant="secondary" onClick={() => setOpen(false)}>
                  Đã hiểu
                </Button>
              </>
            ) : history ? (
              <>
                <p>
                  Phòng đã có {history} nên không xóa được, để giữ đúng sổ sách.
                </p>
                {info.openInvoices ? (
                  <p className="flex gap-2 rounded-xl bg-warning-soft/70 p-3">
                    <TriangleAlert className="mt-0.5 size-5 shrink-0 text-warning-strong" aria-hidden />
                    <span>
                      Phòng còn {info.openInvoices} hóa đơn chưa thu đủ. Sau khi ngừng, các hóa đơn này vẫn nằm ở mục Hóa đơn và vẫn thu được.
                    </span>
                  </p>
                ) : null}
                <p className="text-muted-foreground">
                  Ngừng sử dụng sẽ ẩn phòng khỏi danh sách, sơ đồ và mô hình 3D, không tính vào giới hạn gói và không nhận hợp
                  đồng mới. Hóa đơn, hợp đồng cũ vẫn xem được. Bạn mở lại phòng lúc nào cũng được.
                </p>
                <Button variant="primary" onClick={() => run("archived")} loading={busy === "archived"} loadingText="Đang lưu…">
                  <Archive aria-hidden /> Ngừng sử dụng phòng {roomCode}
                </Button>
              </>
            ) : (
              <>
                <p>Phòng chưa có hợp đồng, hóa đơn, chỉ số hay yêu cầu sửa chữa nào nên có thể xóa hẳn.</p>
                <p className="text-muted-foreground">
                  Dịch vụ, thiết bị bàn giao và mã QR của phòng sẽ bị xóa theo. Thao tác này không hoàn tác được. Nếu chỉ muốn tạm cất
                  phòng đi, hãy chọn Ngừng sử dụng.
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Button variant="secondary" onClick={() => run("archived")} loading={busy === "archived"} disabled={!!busy} loadingText="Đang lưu…">
                    <Archive aria-hidden /> Ngừng sử dụng
                  </Button>
                  <Button variant="destructive" onClick={() => run("deleted")} loading={busy === "deleted"} disabled={!!busy} loadingText="Đang xóa…">
                    <Trash2 aria-hidden /> Xóa phòng {roomCode}
                  </Button>
                </div>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
