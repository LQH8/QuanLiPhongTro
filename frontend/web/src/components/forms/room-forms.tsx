"use client";

import { useWatch } from "react-hook-form";
import { roomInputSchema, type RoomInput } from "@smarthost/schemas";
import { ROOM_STATUS } from "@smarthost/shared";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { safeAction } from "@/lib/safe-action";
import { createRoomAction, createRoomQrAction, revokeRoomQrAction, updateRoomAction, updateRoomStatusAction } from "@/lib/server/owner-actions";
import { Ban, DoorOpen, Download, Layers, Pencil, Printer, QrCode } from "lucide-react";
import { useRouter } from "next/navigation";
import type { RoomServicePick } from "@smarthost/schemas";
import { normalizeRoomCode } from "@smarthost/shared";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { roomSetupContextAction, type RoomSetupContext } from "@/lib/server/room-actions";
import { AssetEditor, assetProblem, type AssetDraft, ServicePicker, toAssetInput } from "./room-extras";
import { QuotaNote, RoomBatchWizard } from "./room-batch-wizard";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { LogoMark } from "@/components/brand/logo-mark";
import { FormActions, FormDialog } from "./form-dialog";
import { numberOrNull, numberValue, toastResult, unwrapDataErrors, useActionForm } from "./use-action-form";
import { useEffect, useState, useTransition } from "react";

export interface BuildingOption {
  id: string;
  name: string;
  propertyName: string;
  /** `level` drives the room-name pattern of "Tạo nhiều phòng" ({tầng}); falls back to the list position */
  floors: Array<{ id: string; name: string; level?: number }>;
}

/** "Thêm phòng": Tạo 1 phòng | Tạo nhiều phòng — both attach services + handover equipment (atomic save). */
export function CreateRoomDialog({ buildings }: { buildings: BuildingOption[] }) {
  return (
    <FormDialog triggerLabel="Thêm phòng" title="Thêm phòng" description="Tạo một phòng, hoặc cả dãy phòng theo tầng cùng lúc." size="xl">
      {(close) => <CreateRoomTabs buildings={buildings} onDone={close} />}
    </FormDialog>
  );
}

function CreateRoomTabs({ buildings, onDone }: { buildings: BuildingOption[]; onDone: () => void }) {
  const [mode, setMode] = useState<"one" | "many">("one");
  const [setup, setSetup] = useState<RoomSetupContext | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void safeAction(roomSetupContextAction()).then((r) => {
      if (!live) return;
      if (r.ok) setSetup(r.data);
      else setLoadError(r.error.message);
    });
    return () => {
      live = false;
    };
  }, []);
  return (
    <div className="grid gap-5">
      <Segmented
        label="Cách tạo phòng"
        value={mode}
        onChange={(v) => setMode(v === "many" ? "many" : "one")}
        className="w-full sm:w-auto [&>button]:flex-1"
        items={[
          { value: "one", label: "Tạo 1 phòng", icon: DoorOpen },
          { value: "many", label: "Tạo nhiều phòng", icon: Layers },
        ]}
      />
      {loadError ? (
        <p role="alert" className="rounded-2xl bg-danger-soft px-3 py-2.5 text-[15px] font-semibold text-danger-strong">{loadError}</p>
      ) : !setup ? (
        <div className="grid gap-3" aria-busy="true" aria-label="Đang tải bảng giá và hạn mức">
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-2/3" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : mode === "many" ? (
        <RoomBatchWizard buildings={buildings} setup={setup} onDone={onDone} />
      ) : (
        <RoomForm buildings={buildings} onDone={onDone} setup={setup} />
      )}
    </div>
  );
}

/** Values of an existing room for the edit dialog (building is fixed — contracts/invoices hang off it). */
export interface RoomEditValues {
  roomId: string;
  buildingId: string;
  floorId: string | null;
  code: string;
  areaM2: number | null;
  baseRentAmount: number;
  depositAmount: number;
  maxOccupants: number;
  amenities: string[];
  description: string | null;
}

export function EditRoomDialog({ room, building }: { room: RoomEditValues; building: BuildingOption }) {
  return (
    <FormDialog
      triggerLabel="Sửa phòng"
      title={`Sửa phòng ${room.code}`}
      description="Tòa nhà của phòng không đổi được vì hợp đồng và hóa đơn gắn với nó."
      size="lg"
      variant="hero"
      icon={<Pencil />}
    >
      {(close) => <RoomForm buildings={[building]} onDone={close} edit={room} />}
    </FormDialog>
  );
}

function RoomForm({ buildings, onDone, edit, setup }: { buildings: BuildingOption[]; onDone: () => void; edit?: RoomEditValues; setup?: RoomSetupContext }) {
  const router = useRouter();
  const [services, setServices] = useState<RoomServicePick[]>([]);
  const [assets, setAssets] = useState<AssetDraft[]>([]);
  const action = edit
    ? async (values: RoomInput) => unwrapDataErrors(await safeAction(updateRoomAction({ roomId: edit.roomId, data: values })))
    : async (values: RoomInput) => {
        const problem = assetProblem(assets);
        if (problem) return { ok: false as const, error: { code: "VALIDATION_ERROR" as const, message: problem } };
        const r = await safeAction(createRoomAction({ ...values, services, assets: assets.map(toAssetInput) }));
        if (r.ok) router.refresh();
        return r;
      };
  const { form, onSubmit, pending, errorOf } = useActionForm<RoomInput, { id: string }>(roomInputSchema, action, {
    successMessage: edit ? "Đã lưu thay đổi phòng" : "Đã thêm phòng",
    onSuccess: onDone,
    defaultValues: edit
      ? {
          buildingId: edit.buildingId,
          floorId: edit.floorId,
          code: edit.code,
          areaM2: edit.areaM2,
          baseRentAmount: edit.baseRentAmount,
          depositAmount: edit.depositAmount,
          maxOccupants: edit.maxOccupants,
          amenities: edit.amenities,
          description: edit.description ?? "",
        }
      : { buildingId: buildings[0]?.id ?? "", floorId: buildings[0]?.floors[0]?.id ?? null, maxOccupants: 2, amenities: [], baseRentAmount: 3_000_000, depositAmount: 3_000_000 },
  });
  const r = form.register;
  const buildingId = useWatch({ control: form.control, name: "buildingId" });
  const floors = buildings.find((b) => b.id === buildingId)?.floors ?? [];
  const fixedBuilding = edit ? buildings[0] : undefined;
  const code = useWatch({ control: form.control, name: "code" });
  const codeTaken =
    !edit && setup && code?.trim()
      ? (setup.codesByBuilding[buildingId] ?? []).some((c) => normalizeRoomCode(c) === normalizeRoomCode(code))
      : false;
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
      {fixedBuilding ? (
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Tòa nhà</span>
          <p className="flex min-h-11 items-center rounded-xl border border-border bg-surface-muted px-3 text-[15px] text-muted-foreground-subtle">
            {fixedBuilding.propertyName} · {fixedBuilding.name}
          </p>
          <input type="hidden" {...r("buildingId")} />
        </div>
      ) : (
        <FormField id="r-building" label="Tòa nhà" required error={errorOf("buildingId")}>
          <Select {...r("buildingId")}>
            {buildings.map((b) => (
              <option key={b.id} value={b.id}>
                {b.propertyName} · {b.name}
              </option>
            ))}
          </Select>
        </FormField>
      )}
      <FormField id="r-floor" label="Tầng" error={errorOf("floorId")}>
        <Select {...r("floorId", { setValueAs: (v: string) => (v ? v : null) })}>
          <option value="">Không chọn</option>
          {floors.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField id="r-code" label="Mã phòng" required error={errorOf("code") ?? (codeTaken ? "Tòa này đã có phòng mã này" : undefined)}>
        <Input {...r("code")} placeholder="A101" />
      </FormField>
      <FormField id="r-area" label="Diện tích (m²)" error={errorOf("areaM2")}>
        <Input type="number" step="0.5" inputMode="decimal" {...r("areaM2", numberOrNull)} />
      </FormField>
      <FormField id="r-rent" label="Giá thuê (đồng/tháng)" required error={errorOf("baseRentAmount")}>
        <Input type="number" step={50000} inputMode="numeric" {...r("baseRentAmount", numberValue)} />
      </FormField>
      <FormField id="r-deposit" label="Tiền cọc (đồng)" required error={errorOf("depositAmount")}>
        <Input type="number" step={50000} inputMode="numeric" {...r("depositAmount", numberValue)} />
      </FormField>
      <FormField id="r-max" label="Số người tối đa" required error={errorOf("maxOccupants")}>
        <Input type="number" min={1} max={20} inputMode="numeric" {...r("maxOccupants", numberValue)} />
      </FormField>
      <FormField id="r-amen" label="Đặc điểm phòng" hint="Phân cách bằng dấu phẩy" error={errorOf("amenities")}>
        <Input
          {...r("amenities", { setValueAs: (v: unknown) => (Array.isArray(v) ? v : String(v ?? "").split(",").map((s) => s.trim()).filter(Boolean)) })}
          placeholder="Ban công, Cửa sổ, Gác lửng"
        />
      </FormField>
      <FormField id="r-desc" label="Mô tả" error={errorOf("description")} className="sm:col-span-2">
        <Textarea {...r("description")} />
      </FormField>
      {setup && !edit ? (
        <>
          <div className="sm:col-span-2">
            <QuotaNote setup={setup} requested={1} />
          </div>
          <section className="grid gap-2 sm:col-span-2" aria-label="Dịch vụ hằng tháng">
            <h3 className="font-display text-[17px] font-bold">Dịch vụ hằng tháng</h3>
            <ServicePicker services={setup.services} value={services} onChange={setServices} idPrefix="r1" />
          </section>
          <section className="grid gap-2 sm:col-span-2" aria-label="Thiết bị bàn giao">
            <h3 className="font-display text-[17px] font-bold">Thiết bị bàn giao</h3>
            <p className="text-sm text-muted-foreground-subtle">Ghi khi bàn giao để đối chiếu lúc trả phòng. Đền bù tính cho mỗi cái.</p>
            <AssetEditor value={assets} onChange={setAssets} idPrefix="r1" />
          </section>
        </>
      ) : null}
      {edit ? (
        <p className="text-[13px] text-muted-foreground-subtle sm:col-span-2">
          Đổi giá thuê chỉ áp dụng cho hợp đồng mới; hợp đồng đang chạy giữ giá đã ký.
        </p>
      ) : null}
      <div className="sm:col-span-2">
        <FormActions pending={pending} submitLabel={edit ? "Lưu thay đổi" : "Lưu phòng"} onCancel={onDone} />
      </div>
    </form>
  );
}

/** Owner-side room status change (occupied is only set by contract activation). */
export function RoomStatusControl({ roomId, current }: { roomId: string; current: string }) {
  const [pending, start] = useTransition();
  const options = (["vacant", "reserved", "maintenance"] as const).filter((s) => s !== current);
  if (current === "occupied") return null;
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((status) => (
        <Button
          key={status}
          variant="outline"
          size="sm"
          loading={pending}
          onClick={() => start(async () => void toastResult(await safeAction(updateRoomStatusAction({ roomId, status })), "Đã cập nhật trạng thái phòng"))}
        >
          Chuyển sang “{ROOM_STATUS[status].label}”
        </Button>
      ))}
    </div>
  );
}

/**
 * "In mã QR phòng": creates a fresh room QR (server: random token, only its hash stored) and shows a printable
 * card. The link is shown once — print or download it now. Demo mode shows a labelled sample card.
 */
export function RoomQrButton({ roomId, roomCode, buildingName }: { roomId: string; roomCode: string; buildingName: string }) {
  const [pending, start] = useTransition();
  const [card, setCard] = useState<{ id: string | null; url: string; qr: string; sample: boolean } | null>(null);
  const create = () =>
    start(async () => {
      const r = await safeAction(createRoomQrAction({ roomId, purpose: "room_info" }));
      if (r.ok) setCard(r.data);
      else toastResult(r, "");
    });
  const print = () => {
    if (!card) return;
    const w = window.open("", "_blank", "width=480,height=640");
    if (!w) return;
    const doc = w.document;
    doc.title = `Mã QR phòng ${roomCode}`;
    const img = doc.createElement("img");
    img.src = card.qr;
    img.alt = `Mã QR phòng ${roomCode}`;
    img.style.cssText = "width:300px;display:block;margin:24px auto 8px";
    const h = doc.createElement("h1");
    h.textContent = `Phòng ${roomCode}`;
    h.style.cssText = "font:800 32px system-ui;text-align:center;margin:24px 0 0";
    const p = doc.createElement("p");
    p.textContent = `${buildingName} · Quét để xem hóa đơn, báo hỏng`;
    p.style.cssText = "font:500 15px system-ui;text-align:center;margin:0";
    doc.body.append(h, p, img);
    img.onload = () => w.print();
  };
  return (
    <>
      <Button variant="secondary" onClick={create} loading={pending}>
        <QrCode /> In mã QR phòng
      </Button>
      <Dialog open={!!card} onOpenChange={(o) => !o && setCard(null)}>
        <DialogContent title={`Mã QR phòng ${roomCode}`} description={card?.sample ? "Mẫu minh họa (demo) — mã thật chỉ tạo được khi kết nối Supabase." : "Liên kết chỉ hiện một lần. In hoặc tải về ngay."} size="sm">
          {card ? (
            <div className="grid gap-4">
              <div className="surface-hero rounded-3xl p-5 text-center">
                <div className="relative flex items-center justify-center gap-2 font-display text-lg font-extrabold">
                  <LogoMark className="size-7" /> Phòng {roomCode}
                </div>
                <p className="relative text-sm text-hero-muted">{buildingName}</p>
                {/* eslint-disable-next-line @next/next/no-img-element -- generated data URL */}
                <img src={card.qr} alt={`Mã QR phòng ${roomCode}`} className="relative mx-auto mt-4 w-56 rounded-2xl bg-qr-paper p-2" />
                <p className="relative mt-3 text-[13px] font-semibold text-hero-muted">Quét để xem hóa đơn · báo hỏng</p>
              </div>
              {card.sample ? <p className="rounded-xl bg-warning-soft px-3 py-2 text-[13px] font-semibold text-warning-strong">Mẫu (demo) — không dùng được để dán phòng.</p> : null}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
                <ConfirmDialog
                  trigger={
                    <Button variant="ghost" className="text-muted-foreground-subtle">
                      <Ban /> Hủy mã cũ
                    </Button>
                  }
                  title={`Hủy các mã cũ của phòng ${roomCode}?`}
                  description="Mã vừa tạo vẫn dùng được. Các mã đã in trước đó sẽ báo “Mã QR không hợp lệ” khi quét, không khôi phục lại được."
                  confirmLabel="Hủy mã cũ"
                  onConfirm={async () => {
                    const r = await safeAction(revokeRoomQrAction({ roomId, ...(card.id ? { keepId: card.id } : {}) }));
                    return toastResult(r, r.ok && r.data.revoked === 0 ? "Phòng này không có mã cũ nào" : `Đã hủy ${r.ok ? r.data.revoked : 0} mã cũ`);
                  }}
                />
                <Button asChild variant="outline" tone="info">
                  <a href={card.qr} download={`homi-qr-${roomCode}.png`}>
                    <Download /> Tải ảnh
                  </a>
                </Button>
                <Button onClick={print}>
                  <Printer /> In thẻ
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
