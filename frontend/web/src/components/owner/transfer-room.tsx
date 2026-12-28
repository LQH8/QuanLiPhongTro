"use client";

/**
 * "Chuyển phòng" on the contracts page (OWNER/MANAGER; transfer_rental_contract re-checks everything).
 *
 * One form instead of ending a contract and typing a new one: the old room is billed up to the day before the move, the
 * deposit goes along, and the new contract keeps the same people and terms. It still needs both signatures.
 */
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRightLeft, CircleCheck, Receipt } from "lucide-react";
import { addDays, extendEndDate, formatDate, formatVND, todayVN } from "@smarthost/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input, Select } from "@/components/ui/input";
import { toastResult } from "@/components/forms/use-action-form";
import { ContractDocumentsDialog } from "@/components/owner/contract-documents-dialog";
import { HandoverButton } from "@/components/owner/handover/handover-dialog";
import { safeAction } from "@/lib/safe-action";
import { roomMetersAction, transferContractAction, type MoveOutInfo, type TransferResult } from "@/lib/server/contract-actions";
import { ContractInfoLoading, lastReadingHint, METER_LABEL, METERS, readMeters, useContractInfo, Warning, type Meter } from "./move-out";

export interface TransferRoom {
  id: string;
  label: string;
  rent: number;
  deposit: number;
}
type Target = { contractId: string; contractNo: string; roomCode: string };
const OpenTransfer = React.createContext<(target: Target) => void>(() => undefined);

/** Holds the dialog above the list: the list refreshes after the move and the old card loses its buttons. */
export function TransferProvider({ ownerId, rooms, children }: { ownerId: string; rooms: TransferRoom[]; children: React.ReactNode }) {
  const [target, setTarget] = React.useState<Target | null>(null);
  return (
    <OpenTransfer value={setTarget}>
      {children}
      {target ? <TransferDialog key={target.contractId} target={target} rooms={rooms} ownerId={ownerId} onClose={() => setTarget(null)} /> : null}
    </OpenTransfer>
  );
}

export function TransferButton(target: Target) {
  const open = React.use(OpenTransfer);
  return (
    <Button variant="ghost" size="sm" onClick={() => open(target)} aria-label={`Chuyển phòng ${target.roomCode}`}>
      <ArrowRightLeft aria-hidden /> Chuyển phòng
    </Button>
  );
}

function TransferDialog({ target, rooms, ownerId, onClose }: { target: Target; rooms: TransferRoom[]; ownerId: string; onClose: () => void }) {
  const router = useRouter();
  const [result, setResult] = React.useState<TransferResult | null>(null);
  const { info, error, load } = useContractInfo(target.contractId);
  const started = React.useRef(false);
  React.useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);
  // the vacant rooms as they were when the dialog opened: the refresh after the move must not change the form's list
  const [options] = React.useState(rooms);
  const close = () => {
    onClose();
    if (result) router.refresh();
  };
  return (
    <Dialog open onOpenChange={(next) => (next ? undefined : close())}>
      <DialogContent size="md" title={result ? `Đã chuyển sang phòng ${result.newRoomCode}` : `Chuyển phòng · đang ở ${target.roomCode}`}>
        <div className="grid gap-4 text-[15px]" aria-live="polite" aria-busy={!result && !info && !error}>
          {result && info ? (
            <Done result={result} info={info} ownerId={ownerId} onClose={close} />
          ) : error ? (
            <p className="text-danger-strong">{error}</p>
          ) : !info ? (
            <ContractInfoLoading label="Đang tải hợp đồng" />
          ) : options.length === 0 ? (
            <Warning>Chưa có phòng trống để chuyển sang.</Warning>
          ) : (
            <TransferForm info={info} rooms={options} onMoved={setResult} />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function TransferForm({ info, rooms, onMoved }: { info: MoveOutInfo; rooms: TransferRoom[]; onMoved: (r: TransferResult) => void }) {
  const today = todayVN();
  const first = addDays(info.startDate, 2);
  const last = today < info.endDate ? today : info.endDate;
  const [roomId, setRoomId] = React.useState("");
  const [date, setDate] = React.useState(last);
  const [endDate, setEndDate] = React.useState(info.endDate > last ? info.endDate : extendEndDate(last, 12));
  const [rent, setRent] = React.useState("");
  const [deposit, setDeposit] = React.useState(String(info.depositAmount));
  const [old, setOld] = React.useState<Record<Meter, string>>({ electricity: "", water: "" });
  const [start, setStart] = React.useState<Record<Meter, string>>({ electricity: "", water: "" });
  const [known, setKnown] = React.useState<Partial<Record<Meter, number>>>({});
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const wanted = React.useRef("");

  if (first > last) {
    return today > info.endDate ? (
      <Warning>Hợp đồng đã hết hạn ngày {formatDate(info.endDate)}. Gia hạn trước, rồi chuyển phòng.</Warning>
    ) : (
      <Warning>Hợp đồng mới bắt đầu ngày {formatDate(info.startDate)}. Chuyển phòng được từ ngày {formatDate(first)}.</Warning>
    );
  }

  const pickRoom = async (id: string) => {
    wanted.current = id;
    setRoomId(id);
    setKnown({});
    setStart({ electricity: "", water: "" });
    const room = rooms.find((r) => r.id === id);
    if (!room) return;
    setRent(String(room.rent));
    setDeposit(String(Math.max(room.deposit, info.depositAmount)));
    const r = await safeAction(roomMetersAction({ roomId: id }));
    if (!r.ok || wanted.current !== id) return;
    setKnown(r.data);
    // the room stood empty, so its meters should still show these values; the landlord corrects them if not
    setStart((s) => ({
      electricity: s.electricity || (r.data.electricity?.toString() ?? ""),
      water: s.water || (r.data.water?.toString() ?? ""),
    }));
  };

  const extra = Number(deposit) - info.depositAmount;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    const finalReadings = readMeters(old, (m) => info.lastReadings[m]?.value, next, "old-");
    const startReadings = readMeters(start, (m) => known[m], next, "new-");
    if (!roomId) next.room = "Chọn phòng chuyển đến";
    if (!date || date < first || date > last) next.date = `Chọn từ ${formatDate(first)} đến ${formatDate(last)}`;
    if (!endDate || endDate <= date) next.end = "Ngày kết thúc phải sau ngày chuyển";
    if (!(Number(rent) > 0) || !Number.isInteger(Number(rent))) next.rent = "Nhập tiền thuê";
    if (deposit.trim() === "" || !Number.isInteger(Number(deposit)) || extra < 0) next.deposit = `Ít nhất bằng cọc đang giữ (${formatVND(info.depositAmount)})`;
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    const r = await safeAction(transferContractAction({
      contractId: info.contractId,
      newRoomId: roomId,
      movedOn: date,
      endDate,
      rentAmount: Number(rent),
      depositAmount: Number(deposit),
      finalReadings,
      startReadings,
    }));
    setBusy(false);
    if (toastResult(r, "Đã chuyển phòng") && r.ok) onMoved(r.data);
  };

  const noOldMeters = !old.electricity.trim() && !old.water.trim();
  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <p className="text-muted-foreground">
        {info.occupants.map((o) => o.fullName).join(", ")} chuyển sang phòng mới. Tiền cọc và điều khoản hợp đồng được giữ nguyên.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="tr-room" label="Phòng chuyển đến" required error={errors.room}>
          <Select value={roomId} onChange={(e) => void pickRoom(e.target.value)}>
            <option value="">Chọn phòng trống</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField id="tr-date" label="Ngày chuyển" required error={errors.date} hint="Từ ngày này tính tiền phòng mới.">
          <Input type="date" value={date} min={first} max={last} onChange={(e) => setDate(e.target.value)} />
        </FormField>
      </div>

      <MeterFields legend={`Đồng hồ phòng cũ (${info.roomCode})`} prefix="old-" values={old} onChange={setOld} errors={errors} hint={(m) => lastReadingHint(info.lastReadings[m])} />
      {noOldMeters ? <Warning>Không ghi số phòng cũ thì hóa đơn cuối của phòng này không có tiền điện nước.</Warning> : null}
      <MeterFields
        legend="Đồng hồ phòng mới lúc nhận"
        prefix="new-"
        values={start}
        onChange={setStart}
        errors={errors}
        hint={(m) => (known[m] !== undefined ? `Số đang lưu: ${known[m]}` : roomId ? "Phòng chưa có số nào" : undefined)}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <FormField id="tr-rent" label="Tiền thuê (đ/tháng)" required error={errors.rent}>
          <Input type="number" inputMode="numeric" min={0} step={1000} value={rent} onChange={(e) => setRent(e.target.value)} />
        </FormField>
        <FormField id="tr-deposit" label="Tiền cọc (đ)" required error={errors.deposit} hint={`Đang giữ ${formatVND(info.depositAmount)}`}>
          <Input type="number" inputMode="numeric" min={info.depositAmount} step={1000} value={deposit} onChange={(e) => setDeposit(e.target.value)} />
        </FormField>
        <FormField id="tr-end" label="Thuê đến ngày" required error={errors.end}>
          <Input type="date" value={endDate} min={addDays(date || last, 1)} onChange={(e) => setEndDate(e.target.value)} />
        </FormField>
      </div>
      {extra > 0 ? (
        <p className="rounded-xl bg-info-soft p-3">
          Thu thêm tiền cọc: <strong className="tabular-nums">{formatVND(extra)}</strong>
        </p>
      ) : null}
      {info.open.amount > 0 ? (
        <p className="text-[14px] text-muted-foreground">
          Phòng cũ còn nợ {formatVND(info.open.amount)} ({info.open.count} hóa đơn). Khách vẫn trả các hóa đơn đó như thường.
        </p>
      ) : null}
      <Button type="submit" variant="primary" loading={busy} loadingText="Đang chuyển…">
        <ArrowRightLeft aria-hidden /> Chuyển phòng
      </Button>
    </form>
  );
}

function MeterFields({
  legend,
  prefix,
  values,
  onChange,
  errors,
  hint,
}: {
  legend: string;
  prefix: string;
  values: Record<Meter, string>;
  onChange: React.Dispatch<React.SetStateAction<Record<Meter, string>>>;
  errors: Record<string, string>;
  hint: (m: Meter) => string | undefined;
}) {
  return (
    <fieldset className="grid gap-3 sm:grid-cols-2">
      <legend className="mb-1 text-[14px] font-semibold">{legend}</legend>
      {METERS.map((m) => (
        <FormField key={m} id={`tr-${prefix}${m}`} label={`${METER_LABEL[m].label} (${METER_LABEL[m].unit})`} error={errors[prefix + m]} hint={hint(m)}>
          <Input type="number" inputMode="decimal" min={0} step="0.01" value={values[m]} onChange={(e) => onChange((v) => ({ ...v, [m]: e.target.value }))} />
        </FormField>
      ))}
    </fieldset>
  );
}

function Done({ result, info, ownerId, onClose }: { result: TransferResult; info: MoveOutInfo; ownerId: string; onClose: () => void }) {
  const bill = result.old?.finalInvoice;
  const more = result.old?.supplementary;
  const problem = result.oldError ?? result.old?.finalInvoiceError ?? result.old?.supplementaryError;
  const primary = info.occupants.find((o) => o.isPrimary) ?? info.occupants[0];
  return (
    <>
      <p className="flex items-start gap-2 font-semibold text-success-strong">
        <CircleCheck className="mt-0.5 size-5 shrink-0" aria-hidden /> Hợp đồng mới {result.newContractNo} đã có hiệu lực.
      </p>
      <dl className="grid gap-2 rounded-2xl bg-surface-muted p-4">
        <Row label="Cọc chuyển sang phòng mới" value={formatVND(result.carriedDeposit)} />
        {result.extraDeposit > 0 ? <Row label="Cọc cần thu thêm" value={formatVND(result.extraDeposit)} strong /> : null}
        {bill ? <Row label={`Hóa đơn cuối phòng ${info.roomCode}${bill.status === "draft" ? " (nháp)" : ""}`} value={formatVND(bill.totalAmount)} /> : null}
        {more ? <Row label="Điện nước dùng thêm (nháp)" value={formatVND(more.totalAmount)} /> : null}
      </dl>
      {bill && !bill.created && bill.status !== "draft" ? (
        <Warning>
          Hóa đơn tháng này của phòng cũ đã gửi trước khi chuyển nên vẫn tính tiền phòng như cũ. Lập hóa đơn phòng mới xong, sửa bản nháp để bớt
          những ngày bị tính trùng.
        </Warning>
      ) : null}
      {problem ? <Warning>Chưa lập đủ hóa đơn phòng cũ: {problem} Làm lại ở mục Hóa đơn.</Warning> : null}
      {primary ? (
        <div className="grid gap-2">
          <p className="font-semibold">Việc còn lại</p>
          <div className="flex flex-wrap gap-2">
            <ContractDocumentsDialog
              ownerId={ownerId}
              contract={{
                id: result.newContractId,
                contractNo: result.newContractNo,
                roomCode: result.newRoomCode,
                primaryTenantId: primary.tenantId,
                primaryTenantName: primary.fullName,
                signedAt: null,
              }}
            />
            <HandoverButton contractId={result.newContractId} ownerId={ownerId} kind="move_in" label="Biên bản nhận phòng" />
          </div>
        </div>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-2">
        {bill ?? more ? (
          <Button asChild variant="primary">
            <Link href={`/dashboard/invoices/${(more ?? bill)!.id}`}>
              <Receipt aria-hidden /> Xem hóa đơn phòng cũ
            </Link>
          </Button>
        ) : null}
        <Button variant="secondary" onClick={onClose}>
          Xong
        </Button>
      </div>
    </>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt>{label}</dt>
      <dd className={strong ? "font-bold tabular-nums text-warning-strong" : "tabular-nums"}>{value}</dd>
    </div>
  );
}
