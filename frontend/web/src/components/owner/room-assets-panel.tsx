"use client";

/**
 * "Thiết bị bàn giao" of one room — room detail page and the 3D drawer. Holds its own list: every save returns the
 * stored row, so the panel updates in place (no full reload) and stays in sync with the page via revalidatePath.
 *   OWNER/MANAGER (canManage)  thêm / sửa / xóa / đổi tình trạng
 *   STAFF (canInspect)         đổi tình trạng (+ ghi chú) — the DB refuses any other column
 * The list is the reference for the move-out settlement (đối chiếu, trừ cọc); nothing is billed from here.
 */
import * as React from "react";
import { Armchair, ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";
import { ROOM_ASSET_CONDITIONS, type RoomAsset, type RoomAssetCategory, type RoomAssetCondition } from "@smarthost/types";
import { roomAssetInputSchema } from "@smarthost/schemas";
import { ASSET_PRESETS, assetTotalAmount, formatVND, ROOM_ASSET_CATEGORY, ROOM_ASSET_CONDITION } from "@smarthost/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FormField } from "@/components/ui/form-field";
import { IconTile } from "@/components/ui/icon-tile";
import { Input, Select, Textarea } from "@/components/ui/input";
import { AssetConditionBadge, CategorySelect } from "@/components/forms/room-extras";
import { toastResult } from "@/components/forms/use-action-form";
import { safeAction } from "@/lib/safe-action";
import { addRoomAssetAction, deleteRoomAssetAction, setRoomAssetConditionAction, updateRoomAssetAction } from "@/lib/server/room-actions";
import { cn } from "@/lib/utils";

export interface RoomAssetsPanelProps {
  roomId: string;
  roomCode: string;
  initial: RoomAsset[];
  /** false when the room_assets table is not on this database yet (migration pending) */
  available: boolean;
  canManage: boolean;
  canInspect: boolean;
  /** drawer layout: no card chrome, tighter rows */
  compact?: boolean;
}

export function RoomAssetsPanel({ roomId, roomCode, initial, available, canManage, canInspect, compact }: RoomAssetsPanelProps) {
  const [assets, setAssets] = React.useState(initial);
  const [editing, setEditing] = React.useState<RoomAsset | "new" | null>(null);

  const total = assetTotalAmount(assets);
  const counts = Object.fromEntries(ROOM_ASSET_CONDITIONS.map((c) => [c, assets.filter((a) => a.condition === c).length])) as Record<RoomAssetCondition, number>;
  const replace = (row: RoomAsset) => setAssets((list) => (list.some((a) => a.id === row.id) ? list.map((a) => (a.id === row.id ? row : a)) : [...list, row]));

  const changeCondition = async (a: RoomAsset, condition: RoomAssetCondition) => {
    if (condition === a.condition) return;
    setAssets((list) => list.map((x) => (x.id === a.id ? { ...x, condition } : x))); // optimistic
    const r = await safeAction(setRoomAssetConditionAction({ assetId: a.id, condition, note: a.note ?? undefined }));
    if (r.ok) replace(r.data);
    else setAssets((list) => list.map((x) => (x.id === a.id ? a : x)));
    toastResult(r, `${a.name}: ${ROOM_ASSET_CONDITION[condition].label}`);
  };
  const remove = async (a: RoomAsset) => {
    const r = await safeAction(deleteRoomAssetAction({ assetId: a.id }));
    if (r.ok) setAssets((list) => list.filter((x) => x.id !== a.id));
    return toastResult(r, `Đã xóa ${a.name}`);
  };

  const header = (
    <div className={cn("flex flex-wrap items-center justify-between gap-3", compact ? "" : "px-5 pt-5")}>
      <h2 className={cn("flex items-center gap-2 font-display font-bold", compact ? "text-[15px]" : "text-lg text-primary")}>
        {compact ? null : <IconTile icon={Armchair} tone="amber" size="sm" />}
        Thiết bị bàn giao
      </h2>
      {canManage && available ? (
        <Button variant={compact ? "outline" : "secondary"} size="sm" onClick={() => setEditing("new")}>
          <Plus /> Thêm thiết bị
        </Button>
      ) : null}
    </div>
  );

  if (!available) {
    return (
      <div className={compact ? "grid gap-2" : ""}>
        {header}
        <p className={cn("text-[15px] text-muted-foreground-subtle", compact ? "" : "px-5 pb-5 pt-3")}>
          Cần cập nhật cơ sở dữ liệu (migration thiết bị bàn giao) trước khi ghi thiết bị cho phòng.
        </p>
      </div>
    );
  }

  return (
    <div className={compact ? "grid gap-3" : ""}>
      {header}
      <div className={cn("grid gap-3", compact ? "" : "px-5 pb-5 pt-3")}>
        {assets.length ? (
          <>
            <dl className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[15px]">
              <div className="flex items-baseline gap-1.5">
                <dt className="text-muted-foreground-subtle">Tổng giá trị tài sản</dt>
                <dd className="font-bold tabular-nums">{formatVND(total)}</dd>
              </div>
              {ROOM_ASSET_CONDITIONS.filter((c) => counts[c]).map((c) => (
                <div key={c} className="flex items-center gap-1.5">
                  <dt className="sr-only">{ROOM_ASSET_CONDITION[c].label}</dt>
                  <dd>
                    <AssetConditionBadge condition={c} className="tabular-nums" />
                    <span className="ml-1 font-semibold tabular-nums">{counts[c]}</span>
                  </dd>
                </div>
              ))}
            </dl>
            <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border" aria-label={`Thiết bị phòng ${roomCode}`}>
              {assets.map((a) => (
                <li key={a.id} className={cn("grid gap-2 px-3 py-2.5", compact ? "" : "sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4")}>
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-baseline gap-x-2 font-semibold">
                      <span className="truncate">{a.name}</span>
                      <span className="text-[13px] font-medium text-muted-foreground-subtle">{ROOM_ASSET_CATEGORY[a.category]}</span>
                    </p>
                    <p className="text-[13px] tabular-nums text-muted-foreground-subtle">
                      {a.quantity} × {formatVND(a.compensation_amount)} = <span className="font-semibold text-foreground">{formatVND(a.quantity * a.compensation_amount)}</span>
                    </p>
                    {a.note ? <p className="mt-0.5 text-[13px] text-muted-foreground-subtle">Ghi chú: {a.note}</p> : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {canInspect ? (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            aria-label={`Tình trạng ${a.name}: ${ROOM_ASSET_CONDITION[a.condition].label}. Đổi tình trạng`}
                            className="inline-flex min-h-10 items-center gap-1 rounded-full pr-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                          >
                            <AssetConditionBadge condition={a.condition} />
                            <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent className="min-w-48">
                          <DropdownMenuLabel>Tình trạng</DropdownMenuLabel>
                          {ROOM_ASSET_CONDITIONS.map((c) => (
                            <DropdownMenuItem key={c} onSelect={() => void changeCondition(a, c)} aria-current={c === a.condition ? "true" : undefined}>
                              <AssetConditionBadge condition={c} />
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ) : (
                      <AssetConditionBadge condition={a.condition} />
                    )}
                    {canManage ? (
                      <>
                        <Button variant="ghost" size="icon-sm" aria-label={`Sửa ${a.name}`} onClick={() => setEditing(a)}>
                          <Pencil />
                        </Button>
                        <ConfirmDialog
                          title={`Xóa ${a.name}?`}
                          description="Thiết bị sẽ không còn trong danh sách bàn giao của phòng. Nếu thiết bị chỉ hỏng, hãy đổi tình trạng thay vì xóa."
                          confirmLabel="Xóa thiết bị"
                          onConfirm={() => remove(a)}
                          trigger={
                            <Button variant="ghost" tone="danger" size="icon-sm" aria-label={`Xóa ${a.name}`}>
                              <Trash2 />
                            </Button>
                          }
                        />
                      </>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="rounded-2xl border border-dashed border-border-strong px-4 py-3 text-[15px] text-muted-foreground-subtle">
            {canManage ? "Chưa ghi thiết bị nào. Thêm máy lạnh, giường, tủ… để đối chiếu khi khách trả phòng." : "Phòng chưa có danh sách thiết bị bàn giao."}
          </p>
        )}
      </div>

      <Dialog open={editing !== null} onOpenChange={(o) => (o ? null : setEditing(null))}>
        <DialogContent title={editing === "new" ? `Thêm thiết bị · phòng ${roomCode}` : `Sửa thiết bị · phòng ${roomCode}`} size="md">
          {editing !== null ? (
            <AssetForm
              roomId={roomId}
              asset={editing === "new" ? null : editing}
              onSaved={(row) => {
                replace(row);
                setEditing(null);
              }}
              onCancel={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

interface AssetFormState {
  name: string;
  category: RoomAssetCategory;
  quantity: string;
  condition: RoomAssetCondition;
  compensationAmount: string;
  note: string;
}

function AssetForm({ roomId, asset, onSaved, onCancel }: { roomId: string; asset: RoomAsset | null; onSaved: (row: RoomAsset) => void; onCancel: () => void }) {
  const [v, setV] = React.useState<AssetFormState>(() => ({
    name: asset?.name ?? "",
    category: asset?.category ?? "other",
    quantity: String(asset?.quantity ?? 1),
    condition: asset?.condition ?? "good",
    compensationAmount: String(asset?.compensation_amount ?? 0),
    note: asset?.note ?? "",
  }));
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [pending, start] = React.useTransition();
  const listId = React.useId();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const data = {
      name: v.name,
      category: v.category,
      quantity: v.quantity === "" ? Number.NaN : Number(v.quantity),
      condition: v.condition,
      compensationAmount: v.compensationAmount === "" ? 0 : Number(v.compensationAmount),
      note: v.note,
    };
    const parsed = roomAssetInputSchema.safeParse(data);
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const i of parsed.error.issues) errs[String(i.path[0])] ??= i.message;
      setErrors(errs);
      return;
    }
    setErrors({});
    start(async () => {
      const r = asset ? await safeAction(updateRoomAssetAction({ assetId: asset.id, data })) : await safeAction(addRoomAssetAction({ roomId, data }));
      if (!r.ok && r.error.fieldErrors) {
        const errs: Record<string, string> = {};
        for (const [k, m] of Object.entries(r.error.fieldErrors)) if (m[0]) errs[k.replace(/^data\./, "")] = m[0];
        setErrors(errs);
      }
      if (toastResult(r, asset ? `Đã lưu ${parsed.data.name}` : `Đã thêm ${parsed.data.name}`) && r.ok) onSaved(r.data);
    });
  };

  const pickPreset = (name: string) => {
    const p = ASSET_PRESETS.find((x) => x.name === name);
    setV((s) => ({ ...s, name, ...(p && !asset ? { category: p.category, compensationAmount: String(p.compensation_amount) } : {}) }));
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      <FormField id="as-name" label="Tên thiết bị" required error={errors.name} className="sm:col-span-2">
        <Input list={listId} value={v.name} maxLength={80} onChange={(e) => pickPreset(e.target.value)} placeholder="VD: Máy lạnh" autoComplete="off" />
      </FormField>
      <datalist id={listId}>
        {ASSET_PRESETS.map((p) => (
          <option key={p.name} value={p.name} />
        ))}
      </datalist>
      <FormField id="as-cat" label="Nhóm" error={errors.category}>
        <CategorySelect value={v.category} onChange={(category) => setV({ ...v, category })} />
      </FormField>
      <FormField id="as-cond" label="Tình trạng" required error={errors.condition}>
        <Select value={v.condition} onChange={(e) => setV({ ...v, condition: e.target.value as RoomAssetCondition })}>
          {ROOM_ASSET_CONDITIONS.map((c) => (
            <option key={c} value={c}>
              {ROOM_ASSET_CONDITION[c].label}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField id="as-qty" label="Số lượng" required error={errors.quantity}>
        <Input type="number" inputMode="numeric" min={1} max={999} value={v.quantity} onChange={(e) => setV({ ...v, quantity: e.target.value })} />
      </FormField>
      <FormField id="as-value" label="Đền bù mỗi cái (đồng)" required error={errors.compensationAmount} hint={v.compensationAmount ? formatVND(Number(v.compensationAmount) || 0) : undefined}>
        <Input type="number" inputMode="numeric" min={0} step={50000} value={v.compensationAmount} onChange={(e) => setV({ ...v, compensationAmount: e.target.value })} />
      </FormField>
      <FormField id="as-note" label="Ghi chú" error={errors.note} className="sm:col-span-2">
        <Textarea value={v.note} maxLength={300} onChange={(e) => setV({ ...v, note: e.target.value })} placeholder="VD: Trầy nhẹ mặt trước khi bàn giao" className="min-h-20" />
      </FormField>
      <div className="mt-2 flex flex-col-reverse gap-2 sm:col-span-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onCancel}>
          Hủy
        </Button>
        <Button type="submit" loading={pending} loadingText="Đang lưu…">
          {asset ? "Lưu thiết bị" : "Thêm thiết bị"}
        </Button>
      </div>
    </form>
  );
}
