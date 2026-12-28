"use client";

/**
 * Biên bản bàn giao + quyết toán cọc (OWNER/MANAGER; the DB re-checks everything).
 *
 *  Nhận phòng (hợp đồng đang thuê):  Kiểm tra thiết bị → Ký → Xong
 *  Trả phòng  (hợp đồng đã chấm dứt): Kiểm tra thiết bị (cạnh ảnh lúc nhận) → Ký → Quyết toán cọc → Xong
 *
 * A report is a draft until both people sign on this device; then it is locked. Photos go straight from the browser to
 * the private bucket (a draft must exist first, so the first photo saves the draft). Money: the deposit pays open
 * invoices (recorded as payments "Trừ tiền cọc"), then the damage charges; the rest is the refund. The preview uses the
 * same rule; the numbers that count come back from the server.
 */
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Camera, ClipboardCheck, FileText, ImagePlus, PenLine, PiggyBank, Plus, Printer, Trash2, TriangleAlert, X } from "lucide-react";
import { ROOM_ASSET_CONDITIONS, type HandoverKind, type RoomAssetCondition } from "@smarthost/types";
import { formatDate, formatDateTime, formatVND, meterValuesText, previewSettlement, ROOM_ASSET_CONDITION, UTILITY_LABEL } from "@smarthost/shared";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { toastResult } from "@/components/forms/use-action-form";
import { safeAction } from "@/lib/safe-action";
import {
  completeHandoverAction,
  handoverBundleAction,
  handoverFileUrlsAction,
  saveHandoverAction,
  settleDepositAction,
  type HandoverBundle,
  type HandoverReportView,
} from "@/lib/server/handover-actions";
import { cn } from "@/lib/utils";
import { SignaturePad, type SignaturePadHandle } from "./signature-pad";
import { shrinkPhoto, uploadHandoverFile } from "./upload";

type Step = "check" | "sign" | "settle" | "done";
interface Row {
  key: string;
  assetId: string | null;
  name: string;
  quantity: number;
  condition: RoomAssetCondition;
  unit: number;
  damaged: number;
  charge: number;
  chargeTouched: boolean;
  note: string;
  photos: string[];
}

const TONE: Record<string, string> = {
  success: "bg-success-soft text-success-strong",
  warning: "bg-warning-soft text-warning-strong",
  danger: "bg-danger-soft text-danger-strong",
  neutral: "bg-surface-muted text-muted-foreground",
};
const KIND_TITLE: Record<HandoverKind, string> = { move_in: "Biên bản nhận phòng", move_out: "Biên bản trả phòng" };

function ConditionBadge({ condition }: { condition: RoomAssetCondition }) {
  const meta = ROOM_ASSET_CONDITION[condition];
  return <span className={cn("rounded-full px-2 py-0.5 text-[12px] font-semibold", TONE[meta.tone] ?? TONE.neutral)}>{meta.label}</span>;
}

function rowsFrom(bundle: HandoverBundle, kind: HandoverKind): Row[] {
  const own = kind === "move_in" ? bundle.moveIn : bundle.moveOut;
  const mk = (r: Partial<Row> & { name: string }): Row => ({
    key: crypto.randomUUID(),
    assetId: null,
    quantity: 1,
    condition: "good",
    unit: 0,
    damaged: 0,
    charge: 0,
    chargeTouched: false,
    note: "",
    photos: [],
    ...r,
  });
  if (own) {
    return own.items.map((i) =>
      mk({
        assetId: i.asset_id, name: i.name, quantity: i.quantity, condition: i.condition, unit: i.unit_compensation_amount,
        damaged: i.damaged_quantity, charge: i.charge_amount, chargeTouched: i.charge_amount !== i.damaged_quantity * i.unit_compensation_amount,
        note: i.note ?? "", photos: i.photo_paths,
      }),
    );
  }
  // a new report starts from the room's equipment list (current condition and compensation price)
  return bundle.assets.map((a) =>
    mk({ assetId: a.id, name: a.name, quantity: a.quantity, condition: kind === "move_in" ? a.condition : "good", unit: a.compensation_amount }),
  );
}

const toItems = (rows: Row[]) =>
  rows
    .filter((r) => r.name.trim())
    .map((r) => ({
      assetId: r.assetId,
      name: r.name.trim(),
      quantity: r.quantity,
      condition: r.condition,
      unitCompensationAmount: r.unit,
      damagedQuantity: Math.min(r.damaged, r.quantity),
      chargeAmount: r.charge,
      note: r.note.trim() || undefined,
      photoPaths: r.photos,
    }));

function allPaths(b: HandoverBundle): string[] {
  const out: string[] = [];
  for (const r of [b.moveIn, b.moveOut]) {
    if (!r) continue;
    for (const i of r.items) out.push(...i.photo_paths);
    if (r.tenant_signature_path) out.push(r.tenant_signature_path);
    if (r.owner_signature_path) out.push(r.owner_signature_path);
  }
  return out;
}

export function HandoverButton({
  contractId,
  ownerId,
  kind,
  label,
  variant = "ghost",
  size = "sm",
}: {
  contractId: string;
  ownerId: string;
  kind: HandoverKind;
  label?: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [bundle, setBundle] = React.useState<HandoverBundle | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [urls, setUrls] = React.useState<Record<string, string>>({});
  const changed = React.useRef(false);

  const loadUrls = React.useCallback(async (paths: string[]) => {
    const missing = [...new Set(paths)].filter((p) => p && !(p in urls));
    if (!missing.length) return;
    const r = await safeAction(handoverFileUrlsAction({ paths: missing.slice(0, 40) }));
    if (r.ok) setUrls((u) => ({ ...u, ...r.data }));
  }, [urls]);

  const load = React.useCallback(async () => {
    setError(null);
    const r = await safeAction(handoverBundleAction({ contractId }));
    if (!r.ok) return setError(r.error.message);
    setBundle(r.data);
    void loadUrls(allPaths(r.data));
  }, [contractId, loadUrls]);

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      setBundle(null);
      void load();
    } else if (changed.current) {
      changed.current = false;
      router.refresh();
    }
  };

  const Icon = kind === "move_in" ? ClipboardCheck : PiggyBank;
  return (
    <>
      <Button variant={variant} size={size} onClick={() => onOpenChange(true)}>
        <Icon aria-hidden /> {label ?? (kind === "move_in" ? "Biên bản nhận phòng" : "Quyết toán cọc")}
      </Button>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent size="xl" title={bundle ? `${KIND_TITLE[kind]} · phòng ${bundle.contract.roomCode}` : KIND_TITLE[kind]}>
          <div className="grid gap-5 text-[15px]" aria-live="polite" aria-busy={!bundle && !error}>
            {error ? (
              <p className="text-danger-strong">{error}</p>
            ) : !bundle ? (
              <div className="grid gap-2" aria-label="Đang tải biên bản">
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-24 w-full" />
              </div>
            ) : (
              <Flow
                key={`${bundle.moveIn?.status}-${bundle.moveOut?.status}-${bundle.settlement?.id ?? ""}`}
                kind={kind}
                ownerId={ownerId}
                bundle={bundle}
                urls={urls}
                loadUrls={loadUrls}
                reload={async () => {
                  changed.current = true;
                  await load();
                }}
                onClose={() => onOpenChange(false)}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Flow({
  kind,
  ownerId,
  bundle,
  urls,
  loadUrls,
  reload,
  onClose,
}: {
  kind: HandoverKind;
  ownerId: string;
  bundle: HandoverBundle;
  urls: Record<string, string>;
  loadUrls: (paths: string[]) => Promise<void>;
  reload: () => Promise<void>;
  onClose: () => void;
}) {
  const report = kind === "move_in" ? bundle.moveIn : bundle.moveOut;
  const locked = report?.status === "completed";
  const initial: Step = !locked ? "check" : kind === "move_out" && !bundle.settlement && !bundle.contract.transferredTo ? "settle" : "done";
  const [step, setStep] = React.useState<Step>(initial);
  const [rows, setRows] = React.useState<Row[]>(() => rowsFrom(bundle, kind));
  const [note, setNote] = React.useState(report?.note ?? "");
  // starting meter values: the draft's, otherwise what the room last showed
  const [meters, setMeters] = React.useState<Meters>(() => {
    const saved = (m: keyof Meters) => report?.meter_values?.find((x) => x.utility_type === m)?.value;
    const first = (m: keyof Meters) => String((report ? saved(m) : bundle.roomMeters[m]) ?? "");
    return { electricity: first("electricity"), water: first("water") };
  });
  const [reportId, setReportId] = React.useState<string | null>(report?.id ?? null);
  const [busy, setBusy] = React.useState<string | null>(null);

  if (!bundle.configured) {
    return (
      <Notice>
        Tính năng biên bản bàn giao cần cập nhật cơ sở dữ liệu (migration mới) trước khi dùng. Bạn vẫn trả phòng được như bình thường.
      </Notice>
    );
  }
  if (kind === "move_in" && bundle.contract.status !== "active" && !report) {
    return <Notice>Biên bản nhận phòng chỉ lập được khi hợp đồng đang hiệu lực.</Notice>;
  }
  if (kind === "move_out" && bundle.contract.status !== "terminated") {
    return <Notice>Hợp đồng chưa chấm dứt. Dùng nút Trả phòng trước, rồi quay lại quyết toán cọc.</Notice>;
  }

  const save = async (next: Row[] = rows): Promise<string | null> => {
    const typed = (["electricity", "water"] as const).filter((m) => meters[m].trim() !== "").map((m) => ({ utilityType: m, value: Number(meters[m].replace(",", ".")) }));
    if (kind === "move_in" && typed.some((m) => !Number.isFinite(m.value) || m.value < 0)) {
      toastResult({ ok: false, error: { code: "VALIDATION_ERROR", message: "Số điện nước phải là số không âm." } }, "");
      return null;
    }
    const r = await safeAction(saveHandoverAction({
      contractId: bundle.contract.id,
      kind,
      items: toItems(next),
      note: note.trim() || undefined,
      ...(kind === "move_in" ? { meters: typed } : {}),
    }));
    if (!r.ok) {
      toastResult(r, "");
      return null;
    }
    setReportId(r.data.id);
    return r.data.id;
  };

  const addPhoto = async (key: string, file: File) => {
    setBusy(`photo-${key}`);
    try {
      const id = reportId ?? (await save());
      if (!id) return;
      let shrunk: { blob: Blob; ext: string };
      try {
        shrunk = await shrinkPhoto(file);
      } catch (err) {
        // undecodable (HEIC on most browsers): refused rather than uploaded with its GPS metadata
        toastResult({ ok: false, error: { code: "VALIDATION_ERROR", message: err instanceof Error ? err.message : "Không đọc được ảnh." } }, "");
        return;
      }
      const up = await uploadHandoverFile(ownerId, id, shrunk.blob, shrunk.ext);
      if (!up.ok) {
        toastResult({ ok: false, error: { code: "EXTERNAL_SERVICE_ERROR", message: up.message } }, "");
        return;
      }
      const next = rows.map((r) => (r.key === key ? { ...r, photos: [...r.photos, up.path].slice(0, 3) } : r));
      setRows(next);
      if (await save(next)) await loadUrls([up.path]);
    } finally {
      setBusy(null);
    }
  };

  const before = kind === "move_out" ? bundle.moveIn : null;
  const beforeOf = (r: Row) => before?.items.find((i) => (r.assetId && i.asset_id === r.assetId) || i.name === r.name) ?? null;

  return (
    <>
      <Steps kind={kind} step={step} settles={!bundle.contract.transferredTo} />
      {step === "check" ? (
        <CheckStep
          kind={kind}
          rows={rows}
          setRows={setRows}
          note={note}
          setNote={setNote}
          meters={meters}
          setMeters={setMeters}
          bundle={bundle}
          urls={urls}
          beforeOf={beforeOf}
          busy={busy}
          onPhoto={addPhoto}
          onSaveDraft={async () => {
            setBusy("draft");
            const id = await save();
            setBusy(null);
            if (id) toastResult({ ok: true, data: id }, "Đã lưu nháp biên bản");
          }}
          onNext={async () => {
            setBusy("next");
            const id = await save();
            setBusy(null);
            if (id) setStep("sign");
          }}
        />
      ) : step === "sign" && reportId ? (
        <SignStep
          ownerId={ownerId}
          reportId={reportId}
          tenantName={bundle.contract.primaryTenantName}
          onBack={() => setStep("check")}
          onSigned={async () => {
            await reload();
          }}
        />
      ) : step === "settle" ? (
        <SettleStep bundle={bundle} onDone={reload} />
      ) : (
        <DoneStep kind={kind} bundle={bundle} report={report} urls={urls} onClose={onClose} />
      )}
    </>
  );
}

type Meters = Record<"electricity" | "water", string>;

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex gap-2 rounded-xl bg-warning-soft/70 p-3 text-[14px]">
      <TriangleAlert className="mt-0.5 size-5 shrink-0 text-warning-strong" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

function Steps({ kind, step, settles }: { kind: HandoverKind; step: Step; settles: boolean }) {
  const all: Array<{ id: Step; label: string }> = [
    { id: "check", label: kind === "move_in" ? "Đồng hồ và thiết bị" : "Kiểm tra thiết bị" },
    { id: "sign", label: "Ký biên bản" },
    ...(kind === "move_out" && settles ? [{ id: "settle" as Step, label: "Quyết toán cọc" }] : []),
    { id: "done", label: "Xong" },
  ];
  const at = all.findIndex((s) => s.id === step);
  return (
    <ol className="flex flex-wrap gap-2 text-[13px]" aria-label="Các bước">
      {all.map((s, i) => (
        <li
          key={s.id}
          aria-current={i === at ? "step" : undefined}
          className={cn(
            "rounded-full px-3 py-1 font-semibold",
            i === at ? "bg-secondary text-on-strong" : i < at ? "bg-secondary-soft text-secondary-hover" : "bg-surface-muted text-muted-foreground",
          )}
        >
          {i + 1}. {s.label}
        </li>
      ))}
    </ol>
  );
}

function Thumbs({ paths, urls, label }: { paths: string[]; urls: Record<string, string>; label: string }) {
  if (!paths.length) return null;
  return (
    <ul className="flex gap-2" aria-label={label}>
      {paths.map((p, i) => (
        <li key={p}>
          {urls[p] ? (
            <a href={urls[p]} target="_blank" rel="noreferrer" className="block">
              {/* signed URL from private storage: next/image would cache it past its expiry */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={urls[p]} alt={`${label} ${i + 1}`} className="size-16 rounded-xl object-cover" />
            </a>
          ) : (
            <Skeleton className="size-16 rounded-xl" />
          )}
        </li>
      ))}
    </ul>
  );
}

function CheckStep({
  kind,
  rows,
  setRows,
  note,
  setNote,
  meters,
  setMeters,
  bundle,
  urls,
  beforeOf,
  busy,
  onPhoto,
  onSaveDraft,
  onNext,
}: {
  kind: HandoverKind;
  rows: Row[];
  setRows: React.Dispatch<React.SetStateAction<Row[]>>;
  note: string;
  setNote: (v: string) => void;
  meters: Meters;
  setMeters: React.Dispatch<React.SetStateAction<Meters>>;
  bundle: HandoverBundle;
  urls: Record<string, string>;
  beforeOf: (r: Row) => HandoverReportView["items"][number] | null;
  busy: string | null;
  onPhoto: (key: string, file: File) => void;
  onSaveDraft: () => void;
  onNext: () => void;
}) {
  const patch = (key: string, p: Partial<Row>) =>
    setRows((rs) =>
      rs.map((r) => {
        if (r.key !== key) return r;
        const n = { ...r, ...p };
        if (!n.chargeTouched) n.charge = Math.min(n.damaged, n.quantity) * n.unit;
        return n;
      }),
    );
  const total = rows.reduce((s, r) => s + r.charge, 0);

  return (
    <div className="grid gap-4">
      {kind === "move_in" ? (
        <fieldset className="grid gap-3 rounded-2xl border border-border p-3 sm:grid-cols-2">
          <legend className="px-1 font-semibold">Số đồng hồ lúc nhận phòng ({formatDate(bundle.contract.startDate)})</legend>
          {(["electricity", "water"] as const).map((m) => (
            <FormField
              key={m}
              id={`mi-${m}`}
              label={`${UTILITY_LABEL[m].label} (${UTILITY_LABEL[m].unit})`}
              hint={bundle.roomMeters[m] === undefined ? "Phòng chưa có số nào" : `Số đang lưu: ${bundle.roomMeters[m]}`}
            >
              <Input type="number" inputMode="decimal" min={0} step="0.01" value={meters[m]} onChange={(e) => setMeters((v) => ({ ...v, [m]: e.target.value }))} />
            </FormField>
          ))}
          <p className="text-[14px] text-muted-foreground sm:col-span-2">Hóa đơn đầu tiên của khách tính điện nước từ hai số này, sau khi hai bên ký. Phòng không có đồng hồ thì để trống.</p>
        </fieldset>
      ) : null}
      {rows.length === 0 ? (
        <p className="rounded-2xl bg-surface-muted p-4 text-muted-foreground">
          Phòng chưa có danh sách thiết bị. Thêm từng món bên dưới, hoặc bỏ trống nếu phòng không có thiết bị bàn giao.
        </p>
      ) : null}
      <ul className="grid gap-3">
        {rows.map((r) => {
          const prev = beforeOf(r);
          return (
            <li key={r.key} className="grid gap-3 rounded-2xl border border-border p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                {r.assetId ? (
                  <p className="font-semibold">
                    {r.name} <span className="font-normal text-muted-foreground">× {r.quantity}</span>
                  </p>
                ) : (
                  <div className="grid flex-1 gap-2 sm:grid-cols-[1fr_6rem]">
                    <FormField id={`n-${r.key}`} label="Tên thiết bị">
                      <Input value={r.name} maxLength={120} onChange={(e) => patch(r.key, { name: e.target.value })} />
                    </FormField>
                    <FormField id={`q-${r.key}`} label="Số lượng">
                      <Input type="number" min={1} max={999} value={r.quantity} onChange={(e) => patch(r.key, { quantity: Math.max(1, Math.min(999, Number(e.target.value) || 1)) })} />
                    </FormField>
                  </div>
                )}
                {r.assetId ? null : (
                  <Button variant="ghost" size="icon-sm" aria-label={`Bỏ ${r.name || "thiết bị"}`} onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>
                    <Trash2 aria-hidden />
                  </Button>
                )}
              </div>
              {prev ? (
                <div className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-muted p-2 text-[13px]">
                  <span className="text-muted-foreground">Lúc nhận phòng:</span> <ConditionBadge condition={prev.condition} />
                  {prev.note ? <span className="text-muted-foreground">{prev.note}</span> : null}
                  <Thumbs paths={prev.photo_paths} urls={urls} label={`Ảnh ${r.name} lúc nhận`} />
                </div>
              ) : null}
              <div className="grid gap-3 sm:grid-cols-3">
                <FormField id={`c-${r.key}`} label="Tình trạng">
                  <Select value={r.condition} onChange={(e) => patch(r.key, { condition: e.target.value as RoomAssetCondition })}>
                    {ROOM_ASSET_CONDITIONS.map((c) => (
                      <option key={c} value={c}>
                        {ROOM_ASSET_CONDITION[c].label}
                      </option>
                    ))}
                  </Select>
                </FormField>
                {kind === "move_out" ? (
                  <>
                    <FormField id={`d-${r.key}`} label="Số hỏng / thiếu" hint={r.unit ? `Đền bù ${formatVND(r.unit)} mỗi cái` : "Chưa có giá đền bù"}>
                      <Input
                        type="number"
                        min={0}
                        max={r.quantity}
                        value={r.damaged}
                        onChange={(e) => patch(r.key, { damaged: Math.max(0, Math.min(r.quantity, Number(e.target.value) || 0)) })}
                      />
                    </FormField>
                    <FormField id={`m-${r.key}`} label="Tiền đền bù (đ)" hint={r.chargeTouched ? "Đã sửa tay" : "Tự tính, sửa được"}>
                      <Input
                        type="number"
                        min={0}
                        step={1000}
                        value={r.charge}
                        onChange={(e) => patch(r.key, { charge: Math.max(0, Math.trunc(Number(e.target.value) || 0)), chargeTouched: true })}
                      />
                    </FormField>
                  </>
                ) : null}
              </div>
              <FormField id={`t-${r.key}`} label="Ghi chú">
                <Input value={r.note} maxLength={500} placeholder="Trầy nhẹ mặt trước, thiếu remote…" onChange={(e) => patch(r.key, { note: e.target.value })} />
              </FormField>
              <div className="flex flex-wrap items-center gap-2">
                <Thumbs paths={r.photos} urls={urls} label={`Ảnh ${r.name}`} />
                {r.photos.length < 3 ? (
                  <label
                    className={cn(
                      "inline-flex h-16 cursor-pointer items-center gap-2 rounded-xl border-2 border-dashed border-border-strong px-3 text-[14px] font-semibold text-secondary-hover has-[:focus-visible]:border-ring",
                      busy === `photo-${r.key}` && "pointer-events-none opacity-60",
                    )}
                  >
                    {busy === `photo-${r.key}` ? <ImagePlus className="size-5 animate-pulse" aria-hidden /> : <Camera className="size-5" aria-hidden />}
                    {busy === `photo-${r.key}` ? "Đang tải ảnh…" : "Chụp ảnh"}
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="sr-only"
                      disabled={!!busy}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (f) onPhoto(r.key, f);
                      }}
                    />
                  </label>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      <Button
        variant="secondary"
        onClick={() =>
          setRows((rs) => [
            ...rs,
            { key: crypto.randomUUID(), assetId: null, name: "", quantity: 1, condition: "good", unit: 0, damaged: 0, charge: 0, chargeTouched: true, note: "", photos: [] },
          ])
        }
      >
        <Plus aria-hidden /> Thêm thiết bị khác
      </Button>
      <FormField id="ho-note" label="Ghi chú chung">
        <Textarea value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} placeholder="Phòng sạch, đã nhận đủ chìa khóa…" />
      </FormField>
      {kind === "move_out" ? (
        <p className="rounded-2xl bg-surface-muted p-3 font-semibold">
          {bundle.contract.transferredTo ? "Tổng đền bù khách phải trả" : "Tổng đền bù trừ vào cọc"}: <span className="tabular-nums">{formatVND(total)}</span>
        </p>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-2">
        <Button variant="outline" onClick={onSaveDraft} loading={busy === "draft"} disabled={!!busy} loadingText="Đang lưu…">
          Lưu nháp
        </Button>
        <Button variant="primary" onClick={onNext} loading={busy === "next"} disabled={!!busy} loadingText="Đang lưu…">
          <PenLine aria-hidden /> Tiếp: Ký biên bản
        </Button>
      </div>
    </div>
  );
}

function SignStep({
  ownerId,
  reportId,
  tenantName,
  onBack,
  onSigned,
}: {
  ownerId: string;
  reportId: string;
  tenantName: string;
  onBack: () => void;
  onSigned: () => Promise<void>;
}) {
  const tenantPad = React.useRef<SignaturePadHandle>(null);
  const ownerPad = React.useRef<SignaturePadHandle>(null);
  const [name, setName] = React.useState(tenantName);
  const [signed, setSigned] = React.useState({ tenant: false, owner: false });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);

  const submit = async () => {
    const next: Record<string, string> = {};
    if (name.trim().length < 2) next.name = "Nhập họ tên người thuê";
    if (!signed.tenant) next.tenant = "Người thuê chưa ký";
    if (!signed.owner) next.owner = "Bạn chưa ký";
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      const [tb, ob] = await Promise.all([tenantPad.current?.toBlob(), ownerPad.current?.toBlob()]);
      if (!tb || !ob) return;
      const [tu, ou] = await Promise.all([uploadHandoverFile(ownerId, reportId, tb, "png"), uploadHandoverFile(ownerId, reportId, ob, "png")]);
      if (!tu.ok || !ou.ok) {
        const message = (!tu.ok && tu.message) || (!ou.ok && ou.message) || "Không tải được chữ ký.";
        toastResult({ ok: false, error: { code: "EXTERNAL_SERVICE_ERROR", message } }, "");
        return;
      }
      const r = await safeAction(completeHandoverAction({ reportId, tenantSignedName: name.trim(), tenantSignaturePath: tu.path, ownerSignaturePath: ou.path }));
      if (toastResult(r, "Đã ký biên bản")) await onSigned();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4">
      <p className="text-muted-foreground">
        Hai bên kiểm tra lại danh sách rồi ký ngay trên máy này. Ký xong biên bản được khóa, không sửa được nữa.
      </p>
      <FormField id="ho-name" label="Họ tên người thuê" required error={errors.name}>
        <Input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} autoComplete="off" />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <SignaturePad ref={tenantPad} id="sig-tenant" label="Chữ ký người thuê" error={errors.tenant} onSignedChange={(v) => setSigned((s) => ({ ...s, tenant: v }))} />
        <SignaturePad ref={ownerPad} id="sig-owner" label="Chữ ký chủ nhà / quản lý" error={errors.owner} onSignedChange={(v) => setSigned((s) => ({ ...s, owner: v }))} />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button variant="outline" onClick={onBack} disabled={busy}>
          Quay lại sửa
        </Button>
        <Button variant="primary" onClick={submit} loading={busy} loadingText="Đang ký…">
          <PenLine aria-hidden /> Ký và hoàn tất
        </Button>
      </div>
    </div>
  );
}

function SettleStep({ bundle, onDone }: { bundle: HandoverBundle; onDone: () => Promise<void> }) {
  const damage = (bundle.moveOut?.items ?? []).reduce((s, i) => s + i.charge_amount, 0);
  const p = previewSettlement({ deposit: bundle.contract.depositAmount, openDebts: bundle.openInvoices.map((i) => i.remaining), damage });
  const [method, setMethod] = React.useState<"cash" | "bank_transfer">("cash");
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const blocked = bundle.draftInvoices > 0;
  const debtLeft = bundle.openInvoices.reduce((s, i) => s + i.remaining, 0) - p.debtOffset;

  const submit = async () => {
    setBusy(true);
    const r = await safeAction(settleDepositAction({ contractId: bundle.contract.id, refundMethod: p.refund > 0 ? method : null, note: note.trim() || undefined }));
    setBusy(false);
    if (toastResult(r, "Đã quyết toán cọc")) await onDone();
  };

  return (
    <div className="grid gap-4">
      <SettlementTable
        rows={[
          ["Tiền cọc đang giữ", formatVND(p.deposit)],
          [`Trừ nợ ${bundle.openInvoices.length} hóa đơn`, `− ${formatVND(p.debtOffset)}`],
          ["Trừ đền bù thiết bị", `− ${formatVND(p.damageCovered)}`],
        ]}
        total={[p.refund > 0 || p.damageUnpaid === 0 ? "Hoàn lại cho người thuê" : "Khách còn nợ đền bù", formatVND(p.refund > 0 ? p.refund : p.damageUnpaid)]}
        good={p.refund > 0 || p.damageUnpaid === 0}
      />
      {debtLeft > 0 ? (
        <Notice>Cọc không đủ trả hết nợ: còn {formatVND(debtLeft)} trên hóa đơn, khách vẫn thanh toán bằng mã QR như thường.</Notice>
      ) : null}
      {p.damageUnpaid > 0 && p.refund === 0 ? <Notice>Khoản đền bù vượt cọc ({formatVND(p.damageUnpaid)}) bạn thu trực tiếp với khách.</Notice> : null}
      {blocked ? (
        <Notice>
          Hợp đồng còn {bundle.draftInvoices} hóa đơn nháp (thường là hóa đơn tháng cuối). Phát hành hoặc hủy trước rồi quyết toán.{" "}
          <Link href="/dashboard/invoices?status=draft" className="font-semibold text-secondary underline-offset-4 hover:underline">
            Mở hóa đơn nháp
          </Link>
        </Notice>
      ) : null}
      {p.refund > 0 ? (
        <Segmented
          label="Cách hoàn cọc"
          value={method}
          onChange={(v) => setMethod(v as "cash" | "bank_transfer")}
          items={[
            { value: "cash", label: "Tiền mặt" },
            { value: "bank_transfer", label: "Chuyển khoản" },
          ]}
        />
      ) : null}
      <FormField id="st-note" label="Ghi chú quyết toán">
        <Textarea value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder="Đã hoàn tiền mặt tại phòng…" />
      </FormField>
      <p className="text-[14px] text-muted-foreground">
        Khoản trừ nợ được ghi là thanh toán &quot;Trừ tiền cọc&quot; trên từng hóa đơn. Quyết toán xong không sửa được nữa.
      </p>
      <Button variant="primary" onClick={submit} loading={busy} disabled={blocked} loadingText="Đang quyết toán…">
        <PiggyBank aria-hidden /> Quyết toán cọc
      </Button>
    </div>
  );
}

function SettlementTable({ rows, total, good }: { rows: Array<[string, string]>; total: [string, string]; good: boolean }) {
  return (
    <dl className="grid gap-2 rounded-2xl bg-surface-muted p-4">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-3">
          <dt>{k}</dt>
          <dd className="tabular-nums">{v}</dd>
        </div>
      ))}
      <div className="flex justify-between gap-3 border-t border-border pt-2 font-bold">
        <dt>{total[0]}</dt>
        <dd className={cn("tabular-nums", good ? "text-success-strong" : "text-danger-strong")}>{total[1]}</dd>
      </div>
    </dl>
  );
}

function DoneStep({
  kind,
  bundle,
  report,
  urls,
  onClose,
}: {
  kind: HandoverKind;
  bundle: HandoverBundle;
  report: HandoverReportView | null;
  urls: Record<string, string>;
  onClose: () => void;
}) {
  const s = bundle.settlement;
  return (
    <div className="grid gap-4">
      {report ? (
        <p className="flex items-center gap-2 font-semibold text-success-strong">
          <FileText className="size-5" aria-hidden /> {KIND_TITLE[kind]} đã ký {report.completed_at ? `lúc ${formatDateTime(report.completed_at)}` : ""} bởi{" "}
          {report.tenant_signed_name}
        </p>
      ) : null}
      {kind === "move_in" && report?.meter_values?.length ? <p>Số đồng hồ lúc nhận: {meterValuesText(report.meter_values)}</p> : null}
      {kind === "move_out" && bundle.contract.transferredTo ? (
        <Notice>
          Khách đã chuyển phòng, tiền cọc nằm ở hợp đồng {bundle.contract.transferredTo.contractNo} và quyết toán khi hợp đồng đó kết thúc.
          {report?.items.some((i) => i.charge_amount) ? " Tiền đền bù ở đây chưa trừ vào cọc, bạn thu trực tiếp hoặc thêm vào hóa đơn." : ""}
        </Notice>
      ) : null}
      <ul className="grid gap-2">
        {(report?.items ?? []).map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-muted px-3 py-2">
            <span className="font-semibold">
              {i.name} × {i.quantity}
            </span>
            <ConditionBadge condition={i.condition} />
            {i.charge_amount ? <span className="tabular-nums text-danger-strong">Đền bù {formatVND(i.charge_amount)}</span> : null}
            <Thumbs paths={i.photo_paths} urls={urls} label={`Ảnh ${i.name}`} />
          </li>
        ))}
      </ul>
      {kind === "move_out" && s ? (
        <SettlementTable
          rows={[
            ["Tiền cọc", formatVND(s.deposit_amount)],
            ["Trừ nợ hóa đơn", `− ${formatVND(s.debt_offset_amount)}`],
            ["Trừ đền bù", `− ${formatVND(s.damage_covered_amount)}`],
          ]}
          total={[
            s.refund_amount > 0 || s.damage_unpaid_amount === 0
              ? `Đã hoàn (${s.refund_method === "bank_transfer" ? "chuyển khoản" : "tiền mặt"})`
              : "Khách còn nợ đền bù",
            formatVND(s.refund_amount > 0 ? s.refund_amount : s.damage_unpaid_amount),
          ]}
          good={s.refund_amount > 0 || s.damage_unpaid_amount === 0}
        />
      ) : null}
      <div className="grid gap-2 sm:grid-cols-2">
        <Button asChild variant="primary">
          <Link href={`/print/handover/${bundle.contract.id}`} target="_blank">
            <Printer aria-hidden /> In biên bản / Lưu PDF
          </Link>
        </Button>
        <Button variant="secondary" onClick={onClose}>
          <X aria-hidden /> Đóng
        </Button>
      </div>
    </div>
  );
}
