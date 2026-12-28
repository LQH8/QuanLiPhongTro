"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus, Save, Trash2 } from "lucide-react";
import { VN_BANKS, bankHolderName, electricityCapPerKwh, electricityRateAboveCap, formatNumber, periodOf, serviceCodeOf } from "@smarthost/shared";
import { setupRatesSchema, setupServicesSchema, bankAccountInputSchema, tiersProblem } from "@smarthost/schemas";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Checkbox, Input, Label, Select } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { toastResult } from "@/components/forms/use-action-form";
import { safeAction } from "@/lib/safe-action";
import { saveBankAccountAction, saveServicesAction, saveUtilityRatesAction } from "@/lib/server/setup-actions";

/**
 * Inline forms for /onboarding/setup steps 3–4. Values are checked here with the shared Zod schemas, then again by the
 * server action and the DB function (set_utility_rate / save_services / save_bank_account) — ownerId comes from the session.
 */

// ── step 3a: electricity & water ───────────────────────────────────────────
export interface SetupRate {
  pricingModel: "flat" | "tiered";
  unitPriceAmount: number | null;
  tiers: Array<{ from: number; to: number | null; unit_price_amount: number }> | null;
}

interface TierRow {
  key: number;
  /** upper bound; null for the last (open) tier */
  to: string;
  price: string;
}

interface RateDraft {
  model: "flat" | "tiered";
  price: string;
  tiers: TierRow[];
}

const DEFAULT_TIERS: Record<"electricity" | "water", Array<{ to: number | null; price: number }>> = {
  // retail household tiers incl. VAT (QĐ 1279/QĐ-BCT), capped at tier 3 — what a landlord may charge
  electricity: [
    { to: 50, price: 2_182 },
    { to: 100, price: 2_255 },
    { to: null, price: 2_618 },
  ],
  water: [
    { to: 10, price: 6_000 },
    { to: 20, price: 8_000 },
    { to: null, price: 12_000 },
  ],
};

let tierKey = 0;
const nextKey = () => ++tierKey;

function draftOf(rate: SetupRate | null, kind: "electricity" | "water", fallbackPrice: number): RateDraft {
  const tiers = rate?.tiers?.length
    ? rate.tiers.map((t) => ({ key: nextKey(), to: t.to === null ? "" : String(t.to), price: String(t.unit_price_amount) }))
    : DEFAULT_TIERS[kind].map((t) => ({ key: nextKey(), to: t.to === null ? "" : String(t.to), price: String(t.price) }));
  return {
    model: rate?.pricingModel ?? "flat",
    price: rate?.unitPriceAmount !== null && rate?.unitPriceAmount !== undefined ? String(rate.unitPriceAmount) : String(fallbackPrice),
    tiers,
  };
}

const toInt = (v: string): number => (v.trim() === "" ? NaN : Number(v));

/** Draft → schema input. Tier "from" is derived (contiguous from 0) so the owner only types upper bounds. */
function rateInput(d: RateDraft) {
  if (d.model === "flat") return { pricingModel: "flat" as const, unitPriceAmount: toInt(d.price), tiers: null };
  let from = 0;
  const tiers = d.tiers.map((t, i) => {
    const last = i === d.tiers.length - 1;
    const to = last ? null : toInt(t.to);
    const row = { from, to, unit_price_amount: toInt(t.price) };
    if (to !== null && Number.isFinite(to)) from = to;
    return row;
  });
  return { pricingModel: "tiered" as const, unitPriceAmount: null, tiers };
}

/** `onSaved`: used by the dialogs in Cài đặt (close after saving); the setup page keeps the form open. */
export function UtilityRatesForm({ electricity, water, onSaved }: { electricity: SetupRate | null; water: SetupRate | null; onSaved?: () => void }) {
  const router = useRouter();
  const [elec, setElec] = React.useState(() => draftOf(electricity, "electricity", electricityCapPerKwh()));
  const [ack, setAck] = React.useState(false);
  const [wat, setWat] = React.useState(() => draftOf(water, "water", 20_000));
  const [error, setError] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const input = { propertyId: null, effectiveFrom: periodOf(), electricity: rateInput(elec), water: rateInput(wat), ackAboveCap: ack };
    const parsed = setupRatesSchema.safeParse(input);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const which = issue?.path[0] === "water" ? "Nước" : "Điện";
      setError(`${which}: ${issue?.message ?? "Giá không hợp lệ"}`);
      return;
    }
    if (aboveCap && !ack) {
      setError(`Điện: giá cao hơn ${formatNumber(cap)} đ/kWh. Đánh dấu xác nhận bên dưới nếu vẫn giữ giá này.`);
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await safeAction(saveUtilityRatesAction(input));
      if (toastResult(result, "Đã lưu giá điện nước")) {
        router.refresh();
        onSaved?.();
      }
    });
  };

  const cap = electricityCapPerKwh();
  const e = rateInput(elec);
  const aboveCap = electricityRateAboveCap({ pricing_model: e.pricingModel, unit_price_amount: e.unitPriceAmount, tiers: e.tiers });
  return (
    <form onSubmit={submit} noValidate className="space-y-4" aria-label="Giá điện nước">
      <RateEditor id="rate-electricity" title="Giá điện" unit="kWh" draft={elec} onChange={setElec} />
      {aboveCap ? (
        <div role="note" className="grid gap-2 rounded-2xl bg-warning-soft px-4 py-3 text-[14px]">
          <p>
            Giá điện cho thuê không nên vượt <strong>{formatNumber(cap)} đ/kWh</strong> (bậc 3 giá bán lẻ điện sinh hoạt, gồm VAT). Thu cao hơn có thể bị xử phạt và
            người thuê có quyền khiếu nại.
          </p>
          <label className="flex items-start gap-2">
            <Checkbox checked={ack} onChange={(ev) => setAck(ev.target.checked)} className="mt-0.5" />
            Tôi đã đọc cảnh báo và vẫn giữ giá này
          </label>
        </div>
      ) : null}
      <RateEditor id="rate-water" title="Giá nước" unit="m³" draft={wat} onChange={setWat} />
      {error ? (
        <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-2.5 text-[14px] font-medium text-danger-strong">
          {error}
        </p>
      ) : null}
      <p className="text-[13px] text-muted-foreground-subtle">Áp dụng cho mọi khu trọ từ hóa đơn tháng này. Giá cũ được giữ lại cho các tháng trước.</p>
      <Button type="submit" loading={pending} loadingText="Đang lưu…">
        <Save aria-hidden /> Lưu giá điện nước
      </Button>
    </form>
  );
}

function RateEditor({ id, title, unit, draft, onChange }: { id: string; title: string; unit: string; draft: RateDraft; onChange: (d: RateDraft) => void }) {
  // "from" of each tier is derived from the previous upper bound (see rateInput)
  const derived = draft.model === "tiered" ? (rateInput(draft).tiers ?? []) : [];
  const starts = derived.map((t) => t.from);
  const problem = draft.model === "tiered" ? tiersProblem(derived.map((t) => ({ from: t.from, to: t.to !== null && Number.isFinite(t.to) ? t.to : null }))) : null;
  const setTier = (key: number, patch: Partial<TierRow>) => onChange({ ...draft, tiers: draft.tiers.map((t) => (t.key === key ? { ...t, ...patch } : t)) });
  return (
    <fieldset className="rounded-2xl border border-border p-4" data-testid={id}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <legend className="float-left text-[15px] font-bold">{title}</legend>
        <Segmented
          size="sm"
          label={`Cách tính ${title.toLowerCase()}`}
          value={draft.model}
          onChange={(v) => onChange({ ...draft, model: v as RateDraft["model"] })}
          items={[
            { value: "flat", label: "Một giá" },
            { value: "tiered", label: "Bậc thang" },
          ]}
        />
      </div>
      {draft.model === "flat" ? (
        <FormField id={`${id}-price`} label={`Đơn giá (đ/${unit})`} className="mt-3 max-w-xs" required>
          <Input type="number" inputMode="numeric" min={0} step={100} value={draft.price} onChange={(e) => onChange({ ...draft, price: e.target.value })} />
        </FormField>
      ) : (
        <div className="mt-3 space-y-2">
          {draft.tiers.map((t, i) => {
            const last = i === draft.tiers.length - 1;
            const rowFrom = starts[i] ?? 0;
            return (
              <div key={t.key} className="grid grid-cols-[auto_1fr_1fr_auto] items-end gap-2">
                <span className="pb-2.5 text-[13px] font-semibold tabular-nums text-muted-foreground">Bậc {i + 1}</span>
                <div className="flex flex-col gap-1">
                  <Label htmlFor={`${id}-to-${t.key}`} className="text-[12px] text-muted-foreground-subtle">
                    Từ {rowFrom} đến ({unit})
                  </Label>
                  {last ? (
                    <Input id={`${id}-to-${t.key}`} value="trở lên" disabled readOnly />
                  ) : (
                    <Input id={`${id}-to-${t.key}`} type="number" inputMode="numeric" min={rowFrom + 1} value={t.to} onChange={(e) => setTier(t.key, { to: e.target.value })} />
                  )}
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor={`${id}-price-${t.key}`} className="text-[12px] text-muted-foreground-subtle">
                    Đơn giá (đ/{unit})
                  </Label>
                  <Input id={`${id}-price-${t.key}`} type="number" inputMode="numeric" min={0} step={100} value={t.price} onChange={(e) => setTier(t.key, { price: e.target.value })} />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Xóa bậc ${i + 1}`}
                  disabled={draft.tiers.length <= 1}
                  onClick={() => onChange({ ...draft, tiers: draft.tiers.filter((x) => x.key !== t.key) })}
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
            );
          })}
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={draft.tiers.length >= 10}
              onClick={() => {
                // new tier goes before the open-ended last one
                const tiers = [...draft.tiers];
                const lastFrom = starts[starts.length - 1] ?? 0;
                tiers.splice(tiers.length - 1, 0, { key: nextKey(), to: String(lastFrom + 50), price: tiers[tiers.length - 1]?.price ?? "0" });
                onChange({ ...draft, tiers });
              }}
            >
              <Plus aria-hidden /> Thêm bậc
            </Button>
            {problem ? (
              <span role="status" className="text-[13px] font-medium text-danger-strong">
                {problem}
              </span>
            ) : null}
          </div>
        </div>
      )}
    </fieldset>
  );
}

// ── step 3b: services ──────────────────────────────────────────────────────
export interface SetupServiceRow {
  code: string;
  name: string;
  unit: string;
  pricingType: "fixed" | "per_person";
  price: number;
  active: boolean;
}

interface ServiceDraft {
  code: string;
  name: string;
  unit: string;
  pricingType: "fixed" | "per_person";
  price: string;
  enabled: boolean;
  /** already stored (cannot be removed, only switched off) */
  stored: boolean;
}

const PRESETS: Array<Omit<ServiceDraft, "enabled" | "stored">> = [
  { code: "wifi", name: "Wi-Fi", unit: "phòng", pricingType: "fixed", price: "100000" },
  { code: "trash", name: "Rác", unit: "phòng", pricingType: "fixed", price: "20000" },
  { code: "parking", name: "Gửi xe máy", unit: "người", pricingType: "per_person", price: "100000" },
];

/** `applyByDefault` is off in Cài đặt: attaching to every room again would undo services removed from single rooms. */
export function ServicesForm({ services, applyByDefault = true, onSaved }: { services: SetupServiceRow[]; applyByDefault?: boolean; onSaved?: () => void }) {
  const router = useRouter();
  const [rows, setRows] = React.useState<ServiceDraft[]>(() => {
    const stored: ServiceDraft[] = services.map((s) => ({ code: s.code, name: s.name, unit: s.unit, pricingType: s.pricingType, price: String(s.price), enabled: s.active, stored: true }));
    const missing = PRESETS.filter((p) => !stored.some((s) => s.code === p.code)).map((p) => ({ ...p, enabled: services.length === 0, stored: false }));
    return [...stored, ...missing];
  });
  const [applyToAllRooms, setApplyToAllRooms] = React.useState(applyByDefault);
  const [newName, setNewName] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();

  const patch = (code: string, p: Partial<ServiceDraft>) => setRows((rs) => rs.map((r) => (r.code === code ? { ...r, ...p } : r)));

  const addCustom = () => {
    const name = newName.trim();
    if (!name) return;
    const base = serviceCodeOf(name);
    let code = base;
    for (let n = 2; rows.some((r) => r.code === code); n++) code = `${base.slice(0, 27)}_${n}`;
    setRows((rs) => [...rs, { code, name, unit: "phòng", pricingType: "fixed", price: "0", enabled: true, stored: false }]);
    setNewName("");
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    // send stored rows (to switch them on/off) and new rows that are switched on
    const list = rows
      .filter((r) => r.stored || r.enabled)
      .map((r) => ({ code: r.code, name: r.name, unit: r.unit, pricingType: r.pricingType, unitPriceAmount: toInt(r.price), enabled: r.enabled }));
    const input = { services: list, applyToAllRooms };
    const parsed = setupServicesSchema.safeParse(input);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const idx = typeof issue?.path[1] === "number" ? issue.path[1] : -1;
      setError(idx >= 0 ? `${list[idx]?.name ?? "Dịch vụ"}: ${issue?.message}` : (issue?.message ?? "Dịch vụ không hợp lệ"));
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await safeAction(saveServicesAction(input));
      if (toastResult(result, "Đã lưu dịch vụ")) {
        setRows((rs) => rs.map((r) => (r.enabled ? { ...r, stored: true } : r)));
        router.refresh();
        onSaved?.();
      }
    });
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-3" aria-label="Dịch vụ">
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.code} className="grid gap-2 rounded-2xl border border-border p-3 sm:grid-cols-[minmax(0,1fr)_9rem_10rem] sm:items-center">
            <label className="flex min-h-11 cursor-pointer items-center gap-3">
              <Checkbox checked={r.enabled} onChange={(e) => patch(r.code, { enabled: e.target.checked })} />
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-semibold">{r.name}</span>
                <span className="block text-[12px] text-muted-foreground-subtle">{r.pricingType === "per_person" ? "Tính theo số người" : "Cố định mỗi phòng"}</span>
              </span>
            </label>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`svc-${r.code}-price`} className="text-[12px] text-muted-foreground-subtle">
                Giá (đ/{r.unit})
              </Label>
              <Input id={`svc-${r.code}-price`} type="number" inputMode="numeric" min={0} step={1000} value={r.price} disabled={!r.enabled} onChange={(e) => patch(r.code, { price: e.target.value })} />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`svc-${r.code}-type`} className="text-[12px] text-muted-foreground-subtle">
                Cách tính
              </Label>
              <Select
                id={`svc-${r.code}-type`}
                value={r.pricingType}
                disabled={!r.enabled}
                onChange={(e) => {
                  const pricingType = e.target.value as ServiceDraft["pricingType"];
                  patch(r.code, { pricingType, unit: pricingType === "per_person" ? "người" : "phòng" });
                }}
              >
                <option value="fixed">Theo phòng</option>
                <option value="per_person">Theo người</option>
              </Select>
            </div>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <FormField id="svc-new-name" label="Thêm dịch vụ khác" className="flex-1" hint="Ví dụ: Máy giặt, Thang máy">
          <Input
            value={newName}
            maxLength={80}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addCustom();
              }
            }}
          />
        </FormField>
        <Button type="button" variant="secondary" onClick={addCustom} disabled={!newName.trim()} className="sm:mb-5">
          <Plus aria-hidden /> Thêm
        </Button>
      </div>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl bg-surface-muted px-4 py-2 text-[15px]">
        <Checkbox checked={applyToAllRooms} onChange={(e) => setApplyToAllRooms(e.target.checked)} />
        Gắn các dịch vụ đang bật cho tất cả phòng hiện có
      </label>
      {error ? (
        <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-2.5 text-[14px] font-medium text-danger-strong">
          {error}
        </p>
      ) : null}
      <Button type="submit" loading={pending} loadingText="Đang lưu…">
        <Save aria-hidden /> Lưu dịch vụ
      </Button>
    </form>
  );
}

// ── step 4: receiving bank account ─────────────────────────────────────────
export function BankAccountForm({ hasAccount, onSaved }: { hasAccount: boolean; onSaved?: () => void }) {
  const router = useRouter();
  const [bin, setBin] = React.useState("");
  const [number, setNumber] = React.useState("");
  const [holder, setHolder] = React.useState("");
  const [makeDefault, setMakeDefault] = React.useState(true);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [pending, startTransition] = React.useTransition();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const bank = VN_BANKS.find((b) => b.bin === bin);
    const input = {
      bankBin: bin,
      bankCode: bank?.code ?? "",
      bankName: bank?.name ?? "",
      accountNumber: number.replace(/\s+/g, ""),
      accountName: bankHolderName(holder),
      isDefault: makeDefault,
    };
    const parsed = bankAccountInputSchema.safeParse(input);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "");
        const field = key === "bankCode" || key === "bankName" ? "bankBin" : key;
        next[field] ??= field === "bankBin" ? "Chọn ngân hàng" : issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    startTransition(async () => {
      const result = await safeAction(saveBankAccountAction(input));
      if (!result.ok && result.error.fieldErrors) {
        setErrors(Object.fromEntries(Object.entries(result.error.fieldErrors).map(([k, v]) => [k, v[0] ?? ""])));
      }
      if (toastResult(result, "Đã lưu tài khoản nhận tiền")) {
        setNumber("");
        router.refresh();
        onSaved?.();
      }
    });
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-3 rounded-2xl border border-border p-4 sm:grid-cols-2" aria-label="Tài khoản nhận tiền">
      <p className="text-[15px] font-bold sm:col-span-2">{hasAccount ? "Thêm tài khoản khác" : "Thêm tài khoản nhận tiền"}</p>
      <FormField id="bank-bin" label="Ngân hàng" required error={errors.bankBin} className="sm:col-span-2">
        <Select value={bin} onChange={(e) => setBin(e.target.value)}>
          <option value="">Chọn ngân hàng…</option>
          {VN_BANKS.map((b) => (
            <option key={b.bin} value={b.bin}>
              {b.name} ({b.code})
            </option>
          ))}
        </Select>
      </FormField>
      <FormField id="bank-number" label="Số tài khoản" required error={errors.accountNumber}>
        <Input inputMode="numeric" autoComplete="off" maxLength={23} value={number} onChange={(e) => setNumber(e.target.value)} />
      </FormField>
      <FormField id="bank-holder" label="Tên chủ tài khoản" required error={errors.accountName} hint="Viết hoa không dấu, đúng như trên thẻ">
        <Input autoComplete="off" maxLength={120} value={holder} onChange={(e) => setHolder(e.target.value)} onBlur={() => setHolder((h) => bankHolderName(h))} />
      </FormField>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px] sm:col-span-2">
        <Checkbox checked={makeDefault} onChange={(e) => setMakeDefault(e.target.checked)} />
        Dùng làm tài khoản mặc định trên mã VietQR
      </label>
      <p className="text-[13px] text-muted-foreground-subtle sm:col-span-2">Kiểm tra kỹ số tài khoản: tiền thuê của người thuê chuyển thẳng vào đây.</p>
      <div className="sm:col-span-2">
        <Button type="submit" loading={pending} loadingText="Đang lưu…">
          <Save aria-hidden /> Lưu tài khoản
        </Button>
      </div>
    </form>
  );
}
