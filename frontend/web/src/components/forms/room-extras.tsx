"use client";

/**
 * Shared by "Tạo 1 phòng", the "Tạo nhiều phòng" wizard and the room equipment panel:
 *   ServicePicker  tick services from the price list (Wi-Fi, rác, gửi xe…) with an optional per-room price
 *   AssetEditor    handover equipment: quick-pick presets + custom rows (số lượng, tình trạng, đền bù mỗi cái)
 */
import * as React from "react";
import Link from "next/link";
import { Plus, Trash2 } from "lucide-react";
import { ROOM_ASSET_CATEGORIES, ROOM_ASSET_CONDITIONS, type RoomAssetCategory, type RoomAssetCondition } from "@smarthost/types";
import type { RoomAssetInput, RoomServicePick } from "@smarthost/schemas";
import { ASSET_PRESETS, assetTotalAmount, formatVND, ROOM_ASSET_CATEGORY, ROOM_ASSET_CONDITION } from "@smarthost/shared";
import { Button } from "@/components/ui/button";
import { Checkbox, Input, Select } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/badge";
import type { RoomSetupService } from "@/lib/server/room-actions";
import { cn } from "@/lib/utils";

// ── dịch vụ ────────────────────────────────────────────────────────────────

const PRICING_HINT: Record<string, string> = { fixed: "cố định", per_person: "theo người" };

export function ServicePicker({
  services,
  value,
  onChange,
  idPrefix,
}: {
  services: RoomSetupService[];
  value: RoomServicePick[];
  onChange: (next: RoomServicePick[]) => void;
  idPrefix: string;
}) {
  if (!services.length) {
    return (
      <p className="rounded-2xl bg-surface-muted px-4 py-3 text-[15px] text-muted-foreground-subtle">
        Chưa có dịch vụ trong bảng giá. Thêm Wi-Fi, rác, gửi xe… ở <Link className="font-semibold text-secondary underline-offset-4 hover:underline" href="/dashboard/settings">Cài đặt</Link> rồi gắn vào phòng sau.
      </p>
    );
  }
  const picked = new Map(value.map((v) => [v.serviceId, v]));
  const toggle = (id: string, on: boolean) =>
    onChange(on ? [...value, { serviceId: id, unitPriceAmount: null }] : value.filter((v) => v.serviceId !== id));
  const setPrice = (id: string, raw: string) =>
    onChange(value.map((v) => (v.serviceId === id ? { ...v, unitPriceAmount: raw === "" ? null : Math.max(0, Math.round(Number(raw))) } : v)));
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {services.map((s) => {
        const pick = picked.get(s.id);
        const id = `${idPrefix}-svc-${s.id}`;
        return (
          <li key={s.id} className={cn("rounded-2xl border px-3 py-2.5 transition-colors", pick ? "border-secondary/40 bg-secondary-soft/60" : "border-border bg-surface")}>
            <label htmlFor={id} className="flex min-h-10 cursor-pointer items-center gap-3">
              <Checkbox id={id} checked={Boolean(pick)} onChange={(e) => toggle(s.id, e.target.checked)} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{s.name}</span>
                <span className="block text-[13px] tabular-nums text-muted-foreground-subtle">
                  {formatVND(s.unitPriceAmount)}/{s.unit} · {PRICING_HINT[s.pricingType] ?? s.pricingType}
                </span>
              </span>
            </label>
            {pick ? (
              <div className="mt-2 flex items-center gap-2 pl-[30px]">
                <label htmlFor={`${id}-price`} className="shrink-0 text-[13px] text-muted-foreground-subtle">Giá riêng</label>
                <Input
                  id={`${id}-price`}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={10000}
                  placeholder={String(s.unitPriceAmount)}
                  value={pick.unitPriceAmount ?? ""}
                  onChange={(e) => setPrice(s.id, e.target.value)}
                  className="h-9 sm:h-9"
                />
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

// ── thiết bị ───────────────────────────────────────────────────────────────

export interface AssetDraft {
  key: string;
  name: string;
  category: RoomAssetCategory;
  quantity: number;
  condition: RoomAssetCondition;
  compensationAmount: number;
  note: string;
}

let seq = 0;
export const newAssetKey = () => `a${Date.now().toString(36)}${(seq++).toString(36)}`;

export function draftFromPreset(p: (typeof ASSET_PRESETS)[number]): AssetDraft {
  return { key: newAssetKey(), name: p.name, category: p.category, quantity: 1, condition: "good", compensationAmount: p.compensation_amount, note: "" };
}

export const cloneAssets = (list: AssetDraft[]): AssetDraft[] => list.map((a) => ({ ...a, key: newAssetKey() }));

export function toAssetInput(a: AssetDraft): RoomAssetInput {
  return { name: a.name.trim(), category: a.category, quantity: a.quantity, condition: a.condition, compensationAmount: a.compensationAmount, note: a.note.trim() || undefined };
}

/** First problem in a draft list (shown inline before anything is sent). */
export function assetProblem(list: AssetDraft[]): string | null {
  if (list.some((a) => !a.name.trim())) return "Nhập tên cho mọi thiết bị.";
  if (list.some((a) => !Number.isInteger(a.quantity) || a.quantity < 1 || a.quantity > 999)) return "Số lượng thiết bị từ 1 đến 999.";
  if (list.some((a) => !Number.isInteger(a.compensationAmount) || a.compensationAmount < 0)) return "Giá trị đền bù là số đồng, không âm.";
  if (list.length > 50) return "Tối đa 50 thiết bị mỗi phòng.";
  return null;
}

export function AssetConditionBadge({ condition, className }: { condition: RoomAssetCondition; className?: string }) {
  return <StatusBadge status={condition} map={ROOM_ASSET_CONDITION} className={className} />;
}

export function AssetEditor({
  value,
  onChange,
  idPrefix,
  label = "Thiết bị bàn giao",
}: {
  value: AssetDraft[];
  onChange: (next: AssetDraft[]) => void;
  idPrefix: string;
  label?: string;
}) {
  const names = new Set(value.map((a) => a.name.trim().toLowerCase()));
  const patch = (key: string, p: Partial<AssetDraft>) => onChange(value.map((a) => (a.key === key ? { ...a, ...p } : a)));
  const togglePreset = (p: (typeof ASSET_PRESETS)[number]) =>
    names.has(p.name.toLowerCase())
      ? onChange(value.filter((a) => a.name.trim().toLowerCase() !== p.name.toLowerCase()))
      : onChange([...value, draftFromPreset(p)]);
  const int = (raw: string) => (raw === "" ? 0 : Math.max(0, Math.round(Number(raw))));
  const total = assetTotalAmount(value.map((a) => ({ quantity: a.quantity, compensation_amount: a.compensationAmount })));

  return (
    <div className="grid gap-3">
      <div role="group" aria-label={`Chọn nhanh ${label.toLowerCase()}`} className="flex flex-wrap gap-1.5">
        {ASSET_PRESETS.map((p) => {
          const on = names.has(p.name.toLowerCase());
          return (
            <button
              key={p.name}
              type="button"
              aria-pressed={on}
              onClick={() => togglePreset(p)}
              className={cn(
                "inline-flex min-h-9 items-center gap-1 rounded-full border px-3 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                on ? "border-secondary bg-secondary text-on-strong" : "border-border-strong bg-surface text-foreground hover:bg-surface-muted",
              )}
            >
              {on ? null : <Plus className="size-3.5" aria-hidden />}
              {p.name}
            </button>
          );
        })}
      </div>

      {value.length ? (
        <div className="overflow-hidden rounded-2xl border border-border">
          <div className="hidden grid-cols-[minmax(0,1.6fr)_5.5rem_9.5rem_9rem_2.75rem] gap-2 bg-surface-muted px-3 py-2 text-[13px] font-semibold text-muted-foreground-subtle sm:grid">
            <span>Thiết bị</span>
            <span>Số lượng</span>
            <span>Tình trạng</span>
            <span>Đền bù / cái</span>
            <span className="sr-only">Xóa</span>
          </div>
          <ul className="divide-y divide-border">
            {value.map((a, i) => {
              const id = `${idPrefix}-asset-${a.key}`;
              return (
                <li key={a.key} className="grid grid-cols-[1fr_auto] gap-2 px-3 py-2.5 sm:grid-cols-[minmax(0,1.6fr)_5.5rem_9.5rem_9rem_2.75rem] sm:items-center">
                  <Input
                    aria-label={`Tên thiết bị ${i + 1}`}
                    id={`${id}-name`}
                    value={a.name}
                    maxLength={80}
                    placeholder="VD: Tủ giày"
                    aria-invalid={a.name.trim() ? undefined : true}
                    onChange={(e) => patch(a.key, { name: e.target.value })}
                  />
                  <Button type="button" variant="ghost" tone="danger" size="icon" className="sm:order-last" aria-label={`Bỏ ${a.name || `thiết bị ${i + 1}`}`} onClick={() => onChange(value.filter((x) => x.key !== a.key))}>
                    <Trash2 />
                  </Button>
                  <div className="col-span-2 grid grid-cols-[5rem_1fr] gap-2 sm:contents">
                    <Input
                      aria-label={`Số lượng ${a.name || `thiết bị ${i + 1}`}`}
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={999}
                      value={a.quantity}
                      onChange={(e) => patch(a.key, { quantity: Math.min(999, int(e.target.value)) })}
                    />
                    <Select aria-label={`Tình trạng ${a.name || `thiết bị ${i + 1}`}`} value={a.condition} onChange={(e) => patch(a.key, { condition: e.target.value as RoomAssetCondition })}>
                      {ROOM_ASSET_CONDITIONS.map((c) => (
                        <option key={c} value={c}>
                          {ROOM_ASSET_CONDITION[c].label}
                        </option>
                      ))}
                    </Select>
                    <Input
                      aria-label={`Đền bù mỗi ${a.name || `thiết bị ${i + 1}`} (đồng)`}
                      className="col-span-2 sm:col-span-1"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      step={50000}
                      value={a.compensationAmount}
                      onChange={(e) => patch(a.key, { compensationAmount: int(e.target.value) })}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="flex items-center justify-between gap-3 border-t border-border bg-surface-muted/60 px-3 py-2 text-[15px]">
            <span className="text-muted-foreground-subtle">{value.length} thiết bị</span>
            <span>
              Tổng giá trị <strong className="tabular-nums">{formatVND(total)}</strong>
            </span>
          </div>
        </div>
      ) : (
        <p className="rounded-2xl border border-dashed border-border-strong px-4 py-3 text-[15px] text-muted-foreground-subtle">
          Chưa có thiết bị. Chọn nhanh ở trên hoặc thêm thiết bị khác.
        </p>
      )}

      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onChange([...value, { key: newAssetKey(), name: "", category: "other", quantity: 1, condition: "good", compensationAmount: 0, note: "" }])}
        >
          <Plus /> Thêm thiết bị khác
        </Button>
      </div>
    </div>
  );
}

export function CategorySelect({ value, onChange, id }: { value: RoomAssetCategory; onChange: (v: RoomAssetCategory) => void; id?: string }) {
  return (
    <Select id={id} value={value} onChange={(e) => onChange(e.target.value as RoomAssetCategory)}>
      {ROOM_ASSET_CATEGORIES.map((c) => (
        <option key={c} value={c}>
          {ROOM_ASSET_CATEGORY[c]}
        </option>
      ))}
    </Select>
  );
}
