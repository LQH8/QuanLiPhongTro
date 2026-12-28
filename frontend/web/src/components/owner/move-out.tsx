"use client";

/**
 * "Trả phòng" (quyết toán) and "Người ở" (roommates) on the contracts page — OWNER/MANAGER only; the DB re-checks.
 *
 * Trả phòng: the owner picks the move-out day, reads the electricity / water meters and gives a reason. The server
 * terminates the contract with those values, makes the final month's invoice (days lived, meter up to the move-out
 * value) as a draft, and returns a settlement: deposit − what is still owed = refund (or still to collect). The
 * balance is an estimate; the next step (Biên bản trả phòng → Quyết toán cọc, handover/handover-dialog.tsx) checks the
 * equipment, collects both signatures and records the settlement.
 */
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DoorOpen, Receipt, TriangleAlert, UserMinus, UserPlus, Users } from "lucide-react";
import {
  addDays,
  formatDate,
  formatVND,
  OWNER_TERMINATION_GROUNDS,
  TENANT_TERMINATION_GROUNDS,
  TERMINATION_TYPE_LABEL,
  todayVN,
} from "@smarthost/shared";
import type { TerminationType } from "@smarthost/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { toastResult } from "@/components/forms/use-action-form";
import { HandoverButton } from "@/components/owner/handover/handover-dialog";
import { safeAction } from "@/lib/safe-action";
import {
  addContractTenantAction,
  endContractTenantAction,
  moveOutInfoAction,
  settleMoveOutAction,
  type MoveOutInfo,
  type MoveOutResult,
} from "@/lib/server/contract-actions";

export type Meter = "electricity" | "water";
export const METERS = ["electricity", "water"] as const;
export const METER_LABEL: Record<Meter, { label: string; unit: string }> = {
  electricity: { label: "Chỉ số điện", unit: "kWh" },
  water: { label: "Chỉ số nước", unit: "m³" },
};

/** Loads the contract's settlement info; call `load()` when the dialog opens (and after a change). */
export function useContractInfo(contractId: string) {
  const [info, setInfo] = React.useState<MoveOutInfo | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = async () => {
    setInfo(null);
    setError(null);
    const r = await safeAction(moveOutInfoAction({ contractId }));
    if (r.ok) setInfo(r.data);
    else setError(r.error.message);
  };
  return { info, error, load };
}

export function ContractInfoLoading({ label }: { label: string }) {
  return (
    <div className="grid gap-2" aria-label={label}>
      <Skeleton className="h-4 w-11/12" />
      <Skeleton className="h-4 w-3/4" />
      <Skeleton className="mt-2 h-11 w-full" />
    </div>
  );
}

/** Typed meter values → what the server takes. Empty = not read; problems go into `errors` under prefix + meter. */
export function readMeters(values: Record<Meter, string>, lowest: (m: Meter) => number | undefined, errors: Record<string, string>, prefix = "") {
  const out: Array<{ utilityType: Meter; value: number }> = [];
  for (const m of METERS) {
    const raw = values[m].trim().replace(",", ".");
    if (!raw) continue;
    const v = Number(raw);
    const low = lowest(m);
    if (!Number.isFinite(v) || v < 0) errors[prefix + m] = "Nhập số không âm";
    else if (low !== undefined && v < low) errors[prefix + m] = `Không nhỏ hơn số đã chốt (${low})`;
    else out.push({ utilityType: m, value: v });
  }
  return out;
}

export function lastReadingHint(last: MoveOutInfo["lastReadings"][Meter]): string {
  if (!last) return "Chưa có chỉ số tháng trước";
  return last.movedIn ? `Lúc nhận phòng: ${last.value}` : `Đã chốt tháng ${last.period.slice(5, 7)}/${last.period.slice(0, 4)}: ${last.value}`;
}

export function Warning({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex gap-2 rounded-xl bg-warning-soft/70 p-3 text-[14px]">
      <TriangleAlert className="mt-0.5 size-5 shrink-0 text-warning-strong" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

// ── Trả phòng ─────────────────────────────────────────────────────────────────────────────────────────────
type MoveOutTarget = { contractId: string; contractNo: string; roomCode: string };
const OpenMoveOut = React.createContext<(target: MoveOutTarget) => void>(() => undefined);

/**
 * Holds the move-out dialog above the contract list: ending a contract refreshes the list, which removes that card's
 * button (and, under a filter, the whole card). The settlement must stay on screen until the landlord closes it.
 */
export function MoveOutProvider({ ownerId, children }: { ownerId: string; children: React.ReactNode }) {
  const [target, setTarget] = React.useState<MoveOutTarget | null>(null);
  return (
    <OpenMoveOut value={setTarget}>
      {children}
      {target ? <MoveOutDialog key={target.contractId} target={target} ownerId={ownerId} onClose={() => setTarget(null)} /> : null}
    </OpenMoveOut>
  );
}

export function MoveOutButton(target: MoveOutTarget) {
  const open = React.use(OpenMoveOut);
  return (
    <Button variant="ghost" tone="danger" size="sm" className="text-danger-strong" onClick={() => open(target)}>
      <DoorOpen aria-hidden /> Trả phòng
    </Button>
  );
}

function MoveOutDialog({ target, ownerId, onClose }: { target: MoveOutTarget; ownerId: string; onClose: () => void }) {
  const router = useRouter();
  const [result, setResult] = React.useState<MoveOutResult | null>(null);
  const { info, error, load } = useContractInfo(target.contractId);
  const started = React.useRef(false);
  React.useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);
  const close = () => {
    onClose();
    if (result) router.refresh();
  };
  return (
    <Dialog open onOpenChange={(next) => (next ? undefined : close())}>
      <DialogContent size="md" title={result ? `Đã trả phòng ${target.roomCode}` : `Trả phòng ${target.roomCode} · ${target.contractNo}`}>
        <div className="grid gap-4 text-[15px]" aria-live="polite" aria-busy={!result && !info && !error}>
          {result ? (
            <Settlement result={result} ownerId={ownerId} onClose={close} />
          ) : error ? (
            <p className="text-danger-strong">{error}</p>
          ) : !info ? (
            <ContractInfoLoading label="Đang tải hợp đồng" />
          ) : (
            <MoveOutForm info={info} onSettled={setResult} />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function MoveOutForm({ info, onSettled }: { info: MoveOutInfo; onSettled: (r: MoveOutResult) => void }) {
  const today = todayVN();
  const [date, setDate] = React.useState(today < info.endDate ? today : info.endDate);
  const [values, setValues] = React.useState<Record<Meter, string>>({ electricity: "", water: "" });
  const [reason, setReason] = React.useState("");
  const [type, setType] = React.useState<TerminationType>(today >= info.endDate ? "expired" : "mutual");
  const [ground, setGround] = React.useState("");
  const [noticeOn, setNoticeOn] = React.useState(addDays(today, -info.noticeDays));
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const unilateral = type === "owner_unilateral" || type === "tenant_unilateral";
  const grounds = type === "owner_unilateral" ? OWNER_TERMINATION_GROUNDS : TENANT_TERMINATION_GROUNDS;
  const earliest = unilateral && noticeOn ? addDays(noticeOn, info.noticeDays) : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    const finalReadings = readMeters(values, (m) => info.lastReadings[m]?.value, next);
    if (reason.trim().length < 5) next.reason = "Ghi lý do (ít nhất 5 ký tự)";
    if (!date) next.date = "Chọn ngày trả phòng";
    else if (date > today) next.date = "Ngày trả phòng chưa tới. Ghi nhận vào đúng ngày khách trả";
    if (type === "expired" && date && date < info.endDate) next.type = `Hợp đồng còn hiệu lực đến ${formatDate(info.endDate)}`;
    if (unilateral) {
      if (!ground) next.ground = "Chọn căn cứ theo Điều 172";
      if (!noticeOn || noticeOn > today) next.noticeOn = "Nhập ngày đã báo (không sau hôm nay)";
      else if (earliest && date && date < earliest && !next.date) next.date = `Sớm nhất ${formatDate(earliest)} (báo trước ${info.noticeDays} ngày)`;
    }
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    const r = await safeAction(settleMoveOutAction({
      contractId: info.contractId,
      terminatedOn: date,
      reason: reason.trim(),
      finalReadings,
      terminationType: type,
      ...(unilateral ? { ground, noticeOn } : {}),
    }));
    setBusy(false);
    if (toastResult(r, `Đã chấm dứt hợp đồng ${info.contractNo}`) && r.ok) onSettled(r.data);
  };

  const noMeters = !values.electricity.trim() && !values.water.trim();
  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-surface-muted p-3 text-[14px]">
        <div>
          <dt className="text-muted-foreground">Tiền cọc đang giữ</dt>
          <dd className="font-bold tabular-nums">{formatVND(info.depositAmount)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Còn nợ ({info.open.count} hóa đơn)</dt>
          <dd className={info.open.amount ? "font-bold tabular-nums text-danger-strong" : "font-bold tabular-nums"}>{formatVND(info.open.amount)}</dd>
        </div>
        <div className="col-span-2 text-muted-foreground">
          {info.occupants.map((o) => o.fullName).join(", ") || "Không còn ai ở"} · thuê từ {formatDate(info.startDate)}
        </div>
      </dl>

      <FormField id="mo-type" label="Hình thức chấm dứt" required error={errors.type}>
        <Select
          value={type}
          onChange={(e) => {
            setType(e.target.value as TerminationType);
            setGround("");
          }}
        >
          {(Object.keys(TERMINATION_TYPE_LABEL) as TerminationType[]).map((k) => (
            <option key={k} value={k}>
              {TERMINATION_TYPE_LABEL[k]}
            </option>
          ))}
        </Select>
      </FormField>
      {unilateral ? (
        <div className="grid gap-4 rounded-2xl border border-border p-3">
          <FormField id="mo-ground" label="Căn cứ (Luật Nhà ở 2023 Điều 172)" required error={errors.ground}>
            <Select value={ground} onChange={(e) => setGround(e.target.value)}>
              <option value="">Chọn căn cứ</option>
              {grounds.map((g) => (
                <option key={g.code} value={g.code}>
                  {g.label}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField
            id="mo-notice"
            label="Ngày đã báo cho bên kia"
            required
            error={errors.noticeOn}
            hint={earliest ? `Phải báo trước ${info.noticeDays} ngày: chấm dứt sớm nhất ngày ${formatDate(earliest)}` : undefined}
          >
            <Input type="date" value={noticeOn} max={today} min={info.startDate} onChange={(e) => setNoticeOn(e.target.value)} />
          </FormField>
          {type === "owner_unilateral" && ground === "rent_arrears" ? (
            <p className="text-[13px] text-muted-foreground-subtle">Cần ít nhất 3 hóa đơn tiền phòng chưa trả tính đến ngày báo.</p>
          ) : null}
        </div>
      ) : null}

      <FormField id="mo-date" label="Ngày trả phòng" required error={errors.date} hint="Tiền phòng và dịch vụ tháng cuối tính theo số ngày ở.">
        <Input type="date" value={date} min={info.startDate <= today ? info.startDate : undefined} max={today < info.endDate ? today : info.endDate} onChange={(e) => setDate(e.target.value)} />
      </FormField>

      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-1 text-[14px] font-semibold">Chốt đồng hồ hôm trả phòng</legend>
        {(["electricity", "water"] as const).map((m) => {
          const last = info.lastReadings[m];
          return (
            <FormField
              key={m}
              id={`mo-${m}`}
              label={`${METER_LABEL[m].label} (${METER_LABEL[m].unit})`}
              error={errors[m]}
              hint={lastReadingHint(last)}
            >
              <Input
                type="number"
                inputMode="decimal"
                min={last?.value ?? 0}
                step="0.01"
                value={values[m]}
                onChange={(e) => setValues((v) => ({ ...v, [m]: e.target.value }))}
              />
            </FormField>
          );
        })}
      </fieldset>
      {noMeters ? (
        <Warning>
          Không chốt đồng hồ thì hóa đơn cuối của khách này không có tiền điện nước. Số điện nước cả tháng sẽ tính cho người thuê
          sau.
        </Warning>
      ) : null}

      <FormField id="mo-reason" label="Lý do trả phòng" required error={errors.reason}>
        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Hết hạn, chuyển chỗ ở, vi phạm nội quy…" />
      </FormField>

      <p className="text-[14px] text-muted-foreground">
        Hợp đồng sẽ chấm dứt và phòng trở về trống. Hóa đơn tháng cuối được tạo ở dạng nháp để bạn xem lại rồi phát hành. Nếu tháng này đã gửi hóa đơn, Homi chỉ thu thêm phần điện nước dùng sau lần ghi số.
      </p>
      <Button type="submit" variant="destructive" loading={busy} loadingText="Đang quyết toán…">
        <DoorOpen aria-hidden /> Chấm dứt và quyết toán
      </Button>
    </form>
  );
}

function Settlement({ result, ownerId, onClose }: { result: MoveOutResult; ownerId: string; onClose: () => void }) {
  const refund = result.balance >= 0;
  return (
    <>
      <dl className="grid gap-2 rounded-2xl bg-surface-muted p-4 text-[15px]">
        <div className="flex justify-between gap-3">
          <dt>Tiền cọc</dt>
          <dd className="tabular-nums">{formatVND(result.depositAmount)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>Còn phải thu (kể cả hóa đơn tháng cuối)</dt>
          <dd className="tabular-nums">− {formatVND(result.owedAmount)}</dd>
        </div>
        <div className="flex justify-between gap-3 border-t border-border pt-2 font-bold">
          <dt>{refund ? "Tạm tính hoàn cọc" : "Khách còn phải trả thêm"}</dt>
          <dd className={refund ? "tabular-nums text-success-strong" : "tabular-nums text-danger-strong"}>{formatVND(Math.abs(result.balance))}</dd>
        </div>
      </dl>
      {result.finalInvoice ? (
        <p className="text-muted-foreground">
          {result.finalInvoice.created ? "Đã tạo" : "Đã có sẵn"} hóa đơn tháng cuối {formatVND(result.finalInvoice.totalAmount)}
          {result.finalInvoice.status === "draft" ? " (nháp, cần phát hành)" : ""}.
          {result.finalInvoice.created
            ? ""
            : result.finalInvoice.status === "draft"
              ? " Hóa đơn nháp này lập trước khi trả phòng: hủy và tạo lại để tính theo ngày ở và số đồng hồ vừa chốt."
              : " Hóa đơn đã gửi nên giữ nguyên, tiền phòng không tự giảm theo ngày ở."}
        </p>
      ) : (
        <p className="flex gap-2 rounded-xl bg-warning-soft/70 p-3 text-[14px]">
          <TriangleAlert className="mt-0.5 size-5 shrink-0 text-warning-strong" aria-hidden />
          <span>Chưa tạo được hóa đơn tháng cuối{result.finalInvoiceError ? `: ${result.finalInvoiceError}` : ""}. Tạo lại ở mục Hóa đơn.</span>
        </p>
      )}
      {result.supplementary ? (
        <p className="rounded-xl bg-info-soft p-3 text-[15px]">
          {result.supplementaryError
            ? `Đang có sẵn hóa đơn bổ sung ${formatVND(result.supplementary.totalAmount)} chưa phát hành.`
            : `Đã tạo hóa đơn bổ sung ${formatVND(result.supplementary.totalAmount)} cho điện nước dùng thêm (nháp, cần phát hành).`}{" "}
          <Link href={`/dashboard/invoices/${result.supplementary.id}`} className="font-semibold underline underline-offset-4">
            Xem hóa đơn bổ sung
          </Link>
        </p>
      ) : null}
      {result.supplementaryError ? (
        <p className="flex gap-2 rounded-xl bg-warning-soft/70 p-3 text-[14px]">
          <TriangleAlert className="mt-0.5 size-5 shrink-0 text-warning-strong" aria-hidden />
          <span>Chưa thu được điện nước dùng thêm: {result.supplementaryError} Mở hóa đơn tháng cuối rồi bấm Thu thêm để làm lại.</span>
        </p>
      ) : null}
      <p className="text-[14px] text-muted-foreground">
        Số hoàn cọc ở trên là tạm tính. Bước tiếp theo: kiểm tra thiết bị, hai bên ký biên bản trả phòng, rồi quyết toán cọc
        (cọc trừ nợ và đền bù, phần còn lại hoàn cho khách). Phát hành hoặc hủy các hóa đơn nháp trước khi quyết toán.
      </p>
      <HandoverButton contractId={result.contractId} ownerId={ownerId} kind="move_out" label="Kiểm tra thiết bị & quyết toán cọc" variant="soft" size="md" />
      <div className="grid gap-2 sm:grid-cols-2">
        {result.finalInvoice ? (
          <Button asChild variant="primary">
            <Link href={`/dashboard/invoices/${result.finalInvoice.id}`}>
              <Receipt aria-hidden /> Xem hóa đơn cuối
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

// ── Người ở ghép ──────────────────────────────────────────────────────────────────────────────────────────
export function CoTenantsButton({
  contractId,
  roomCode,
  count,
  candidates,
}: {
  contractId: string;
  roomCode: string;
  count: number;
  /** renters with no active contract — the ones who can move in */
  candidates: Array<{ id: string; name: string; phone: string }>;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const { info, error, load } = useContractInfo(contractId);
  const today = todayVN();
  const [tenantId, setTenantId] = React.useState("");
  const [joined, setJoined] = React.useState(today);
  const [busy, setBusy] = React.useState<string | null>(null);

  const changed = async () => {
    await load();
    router.refresh();
  };
  const add = async () => {
    if (!selected) return;
    setBusy("add");
    const r = await safeAction(addContractTenantAction({ contractId, tenantId: selected, date: joined }));
    setBusy(null);
    if (toastResult(r, "Đã thêm người ở cùng")) await changed();
  };
  const leave = async (id: string, name: string) => {
    setBusy(id);
    const r = await safeAction(endContractTenantAction({ contractId, tenantId: id, date: today }));
    setBusy(null);
    if (toastResult(r, `${name} đã chuyển đi`)) await changed();
  };

  const onContract = new Set(info?.occupants.map((o) => o.tenantId) ?? []);
  const free = candidates.filter((c) => !onContract.has(c.id));
  const selected = free.some((f) => f.id === tenantId) ? tenantId : (free[0]?.id ?? "");
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          setOpen(true);
          void load();
        }}
        aria-label={`Người ở phòng ${roomCode}: ${count} người`}
      >
        <Users aria-hidden /> {count} người
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent size="sm" title={`Người ở phòng ${roomCode}`}>
          <div className="grid gap-4 text-[15px]" aria-live="polite" aria-busy={!info && !error}>
            {error ? (
              <p className="text-danger-strong">{error}</p>
            ) : !info ? (
              <ContractInfoLoading label="Đang tải danh sách người ở" />
            ) : (
              <>
                <ul className="grid gap-2">
                  {info.occupants.map((o) => (
                    <li key={o.tenantId} className="flex items-center justify-between gap-3 rounded-xl bg-surface-muted px-3 py-2">
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{o.fullName}</span>
                        <span className="text-[13px] text-muted-foreground">
                          {o.isPrimary ? "Người đứng tên" : `Ở từ ${formatDate(o.joinedAt)}`}
                        </span>
                      </span>
                      {o.isPrimary ? null : (
                        <Button
                          variant="ghost"
                          tone="danger"
                          size="sm"
                          onClick={() => leave(o.tenantId, o.fullName)}
                          loading={busy === o.tenantId}
                          disabled={!!busy}
                          loadingText="Đang lưu…"
                        >
                          <UserMinus aria-hidden /> Chuyển đi hôm nay
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
                <p className="text-[14px] text-muted-foreground">
                  Dịch vụ tính theo người dùng số người ở trong tháng. Người đứng tên chuyển đi thì dùng Trả phòng.
                </p>
                {free.length ? (
                  <fieldset className="grid gap-3 border-t border-border pt-4">
                    <legend className="sr-only">Thêm người ở cùng</legend>
                    <FormField id="co-tenant" label="Thêm người ở cùng">
                      <Select value={selected} onChange={(e) => setTenantId(e.target.value)}>
                        {free.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} · {t.phone}
                          </option>
                        ))}
                      </Select>
                    </FormField>
                    <FormField id="co-joined" label="Ngày dọn vào">
                      <Input type="date" value={joined} min={info.startDate} max={info.endDate} onChange={(e) => setJoined(e.target.value)} />
                    </FormField>
                    <Button variant="secondary" onClick={add} loading={busy === "add"} disabled={!!busy || !selected} loadingText="Đang thêm…">
                      <UserPlus aria-hidden /> Thêm vào hợp đồng
                    </Button>
                  </fieldset>
                ) : (
                  <p className="border-t border-border pt-4 text-[14px] text-muted-foreground">
                    Thêm người ở cùng ở mục Người thuê trước, rồi quay lại đây.
                  </p>
                )}
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
