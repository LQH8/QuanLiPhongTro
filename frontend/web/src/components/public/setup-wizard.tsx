"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Building2, Check, DoorOpen, Landmark, ListChecks, MapPinned, Settings, Sparkles } from "lucide-react";
import { formatVND } from "@smarthost/shared";
import { Button, buttonVariants } from "@/components/ui/button";
import { IconTile, type TileTone } from "@/components/ui/icon-tile";
import { CreateBuildingDialog, CreatePropertyDialog } from "@/components/forms/property-forms";
import { CreateRoomDialog, type BuildingOption } from "@/components/forms/room-forms";
import { cn } from "@/lib/utils";
import { BankAccountForm, ServicesForm, UtilityRatesForm, type SetupRate, type SetupServiceRow } from "./setup-forms";

export interface SetupData {
  properties: Array<{ id: string; name: string; address: string; buildingCount: number; roomCount: number }>;
  buildings: BuildingOption[];
  roomCount: number;
  services: Array<{ id: string; name: string; unit: string; price: number }>;
  /** every service of the owner (active or not), for the editable list in step 3 */
  serviceCatalog: SetupServiceRow[];
  /** current owner-wide rates (property_id null), null = not set yet */
  rates: { electricity: SetupRate | null; water: SetupRate | null };
  bankAccounts: Array<{ id: string; bankName: string; last4: string; accountName: string; isDefault: boolean }>;
}

const STEPS: Array<{ key: string; title: string; short: string; icon: typeof Building2; tone: TileTone }> = [
  { key: "property", title: "Tạo khu trọ", short: "Khu trọ", icon: MapPinned, tone: "teal" },
  { key: "rooms", title: "Thêm tòa, tầng và phòng", short: "Tòa & phòng", icon: DoorOpen, tone: "sky" },
  { key: "prices", title: "Giá điện nước và dịch vụ", short: "Bảng giá", icon: ListChecks, tone: "coral" },
  { key: "bank", title: "Tài khoản nhận tiền", short: "Nhận tiền", icon: Landmark, tone: "green" },
];

/**
 * First-run setup for a new owner, 4 steps. Completion of each step is read from real data (server props), so the
 * wizard can be left and resumed. Steps 1–2 create records through the same dialogs as the dashboard
 * (server actions, validated again on the server); steps 3–4 save rates, services and the receiving account inline
 * (setup-forms.tsx → set_utility_rate / save_services / save_bank_account).
 */
export function SetupWizard({ data }: { data: SetupData }) {
  useRefreshWhenDialogCloses();
  const done = [data.properties.length > 0, data.roomCount > 0, data.services.length > 0 || data.rates.electricity !== null, data.bankAccounts.length > 0];
  const firstOpen = Math.max(0, done.findIndex((d) => !d));
  const [step, setStep] = React.useState(done.every(Boolean) ? 3 : firstOpen);
  const doneCount = done.filter(Boolean).length;
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const go = (i: number) => {
    setStep(i);
    requestAnimationFrame(() => headingRef.current?.focus());
  };
  const current = STEPS[step]!;

  return (
    <div className="w-full max-w-3xl">
      {/* progress: track fills on the spring curve as steps complete */}
      <div className="rounded-3xl border border-border bg-surface p-4 shadow-card sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[15px] font-bold text-foreground">
            Đã xong <span className="tabular-nums">{doneCount}/4</span> bước
          </p>
          {doneCount === 4 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-[13px] font-bold text-success-strong">
              <Check className="size-4" aria-hidden /> Sẵn sàng thu tiền
            </span>
          ) : null}
        </div>
        <div
          className="mt-3 h-2.5 overflow-hidden rounded-full bg-surface-muted"
          role="progressbar"
          aria-label="Tiến độ thiết lập"
          aria-valuemin={0}
          aria-valuemax={4}
          aria-valuenow={doneCount}
        >
          <span
            className="block h-full origin-left rounded-full bg-brand transition-transform duration-[var(--dur-slow)] ease-[var(--ease-emphasized)]"
            style={{ transform: `scaleX(${Math.max(doneCount, 0.15) / 4})` }}
          />
        </div>
        <ol className="mt-4 grid grid-cols-4 gap-1.5 sm:gap-2">
          {STEPS.map((s, i) => {
            const active = i === step;
            const Icon = s.icon;
            return (
              <li key={s.key}>
                <button
                  type="button"
                  onClick={() => go(i)}
                  aria-current={active ? "step" : undefined}
                  className={cn(
                    "motion-press flex min-h-16 w-full flex-col items-center justify-center gap-1 rounded-2xl px-1 py-2 text-center text-[12px] font-semibold leading-tight transition-colors sm:flex-row sm:justify-start sm:gap-2 sm:px-3 sm:text-left sm:text-[13px]",
                    active ? "bg-brand-soft text-brand-strong ring-1 ring-inset ring-brand/30" : "text-muted-foreground-subtle hover:bg-surface-muted",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-8 shrink-0 place-items-center rounded-full text-[13px] font-bold",
                      done[i] ? "bg-success-strong text-on-strong" : active ? "bg-brand text-brand-foreground" : "bg-surface-muted text-muted-foreground-subtle",
                    )}
                    aria-hidden
                  >
                    {done[i] ? <Check className="size-4" /> : <Icon className="size-4" />}
                  </span>
                  <span>
                    <span className="sr-only">Bước {i + 1}: </span>
                    {s.short}
                    <span className="sr-only">{done[i] ? " (đã xong)" : " (chưa xong)"}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      <section key={current.key} className="mt-4 animate-fade-up rounded-3xl border border-border bg-surface p-5 shadow-card sm:p-7" aria-labelledby="setup-step-title">
        <div className="flex items-start gap-4">
          <IconTile icon={current.icon} tone={current.tone} size="lg" />
          <div className="min-w-0">
            <p className="text-[13px] font-bold text-muted-foreground">Bước {step + 1}/4</p>
            <h2 id="setup-step-title" ref={headingRef} tabIndex={-1} className="font-display text-2xl font-extrabold tracking-tight text-primary outline-none">
              {current.title}
            </h2>
          </div>
        </div>

        <div className="mt-5">
          {step === 0 ? <PropertyStep data={data} /> : null}
          {step === 1 ? <RoomsStep data={data} /> : null}
          {step === 2 ? <PricesStep data={data} /> : null}
          {step === 3 ? <BankStep data={data} /> : null}
        </div>

        <div className="mt-7 flex flex-col-reverse gap-2 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
          {step > 0 ? (
            <Button variant="ghost" size="lg" onClick={() => go(step - 1)}>
              <ArrowLeft aria-hidden /> Quay lại
            </Button>
          ) : (
            <Link href="/dashboard" className={buttonVariants({ variant: "ghost", size: "lg" })}>Để sau</Link>
          )}
          {step < 3 ? (
            <Button size="lg" onClick={() => go(step + 1)}>
              {done[step] ? "Tiếp tục" : "Bỏ qua bước này"} <ArrowRight aria-hidden />
            </Button>
          ) : (
            <Link href="/dashboard" className={buttonVariants({ size: "lg" })}>
              <Sparkles aria-hidden /> Vào trang quản lý
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}

/**
 * The create dialogs revalidate dashboard paths, not this page. Re-read the server data whenever a dialog closes
 * (saved or cancelled), so the step ticks and counts follow what was just created.
 */
function useRefreshWhenDialogCloses() {
  const router = useRouter();
  React.useEffect(() => {
    let open = false;
    const mo = new MutationObserver(() => {
      const now = document.querySelector('[role="dialog"]') !== null;
      if (open && !now) router.refresh();
      open = now;
    });
    mo.observe(document.body, { childList: true });
    return () => mo.disconnect();
  }, [router]);
}

function Done({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-4 inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3 py-1 text-[13px] font-bold text-success-strong">
      <Check className="size-4" aria-hidden /> {children}
    </p>
  );
}

function PropertyStep({ data }: { data: SetupData }) {
  return (
    <>
      <p className="text-[15px] text-muted-foreground-subtle">Khu trọ là một địa chỉ, gồm một hoặc nhiều tòa nhà. Hóa đơn, bảng giá và nhân viên được gắn theo khu trọ.</p>
      {data.properties.length ? (
        <div className="mt-4">
          <Done>Đã có {data.properties.length} khu trọ</Done>
          <ul className="space-y-2">
            {data.properties.map((p) => (
              <li key={p.id} className="flex items-center gap-3 rounded-2xl bg-surface-muted px-4 py-3">
                <Building2 className="size-5 shrink-0 text-brand-strong" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{p.name}</span>
                  <span className="block truncate text-[13px] text-muted-foreground">{p.address}</span>
                </span>
                <span className="text-[13px] tabular-nums text-muted-foreground-subtle">{p.buildingCount} tòa · {p.roomCount} phòng</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="mt-4">
        <CreatePropertyDialog />
      </div>
    </>
  );
}

function RoomsStep({ data }: { data: SetupData }) {
  const properties = data.properties.map((p) => ({ id: p.id, name: p.name }));
  if (!properties.length) {
    return <p className="rounded-2xl bg-warning-soft px-4 py-3 text-[15px] text-warning-strong">Tạo khu trọ ở bước 1 trước, rồi quay lại thêm tòa nhà và phòng.</p>;
  }
  return (
    <>
      <p className="text-[15px] text-muted-foreground-subtle">Nhập số tầng, hệ thống tự tạo các tầng. Sau đó thêm phòng với giá thuê và tiền cọc.</p>
      {data.roomCount ? <Done>Đã có {data.buildings.length} tòa, {data.roomCount} phòng</Done> : null}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-border p-4">
          <p className="font-semibold">1. Tòa nhà và tầng</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">{data.buildings.length ? `${data.buildings.length} tòa nhà` : "Chưa có tòa nhà"}</p>
          <div className="mt-3">
            <CreateBuildingDialog properties={properties} />
          </div>
        </div>
        <div className="rounded-2xl border border-border p-4">
          <p className="font-semibold">2. Phòng</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">{data.roomCount ? `${data.roomCount} phòng` : "Chưa có phòng"}</p>
          <div className="mt-3">
            {data.buildings.length ? <CreateRoomDialog buildings={data.buildings} /> : <p className="text-[13px] text-muted-foreground-subtle">Thêm tòa nhà trước.</p>}
          </div>
        </div>
      </div>
    </>
  );
}

function PricesStep({ data }: { data: SetupData }) {
  const ratesSet = data.rates.electricity !== null && data.rates.water !== null;
  return (
    <>
      <p className="text-[15px] text-muted-foreground-subtle">Giá điện (một giá hoặc bậc thang), giá nước và các dịch vụ như Wi-Fi, rác, gửi xe được dùng để tự tính hóa đơn hằng tháng.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {ratesSet ? <Done>Đã có giá điện nước</Done> : null}
        {data.services.length ? <Done>Đang bật {data.services.length} dịch vụ</Done> : null}
      </div>
      <h3 className="mb-3 mt-2 text-[17px] font-bold">Điện và nước</h3>
      <UtilityRatesForm electricity={data.rates.electricity} water={data.rates.water} />
      <h3 className="mb-3 mt-7 text-[17px] font-bold">Dịch vụ hằng tháng</h3>
      <ServicesForm services={data.serviceCatalog} />
      {data.services.length ? (
        <ul className="mt-4 grid gap-2 sm:grid-cols-2" aria-label="Dịch vụ đang bật">
          {data.services.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 rounded-2xl bg-surface-muted px-4 py-3 text-[15px]">
              <span className="font-semibold">{s.name}</span>
              <span className="tabular-nums text-muted-foreground-subtle">
                {formatVND(s.price)}/{s.unit}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <Link href="/dashboard/settings" className={cn(buttonVariants({ variant: "ghost" }), "mt-4")}>
        <Settings aria-hidden /> Bảng giá theo từng khu trọ trong Cài đặt
      </Link>
    </>
  );
}

function BankStep({ data }: { data: SetupData }) {
  return (
    <>
      <p className="text-[15px] text-muted-foreground-subtle">Mã VietQR trên hóa đơn dẫn tiền thẳng về tài khoản này. Homi không giữ tiền của bạn.</p>
      {data.bankAccounts.length ? (
        <div className="mt-4">
          <Done>Đã có tài khoản nhận tiền</Done>
          <ul className="space-y-2">
            {data.bankAccounts.map((a) => (
              <li key={a.id} className="flex items-center gap-3 rounded-2xl bg-surface-muted px-4 py-3">
                <Landmark className="size-5 shrink-0 text-success-strong" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold">{a.bankName}</span>
                  <span className="block text-[13px] tabular-nums text-muted-foreground">
                    •••• {a.last4} · {a.accountName}
                  </span>
                </span>
                {a.isDefault ? <span className="rounded-full bg-success-soft px-2.5 py-0.5 text-[13px] font-bold text-success-strong">Mặc định</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="mt-4 rounded-2xl bg-warning-soft px-4 py-3 text-[15px] text-warning-strong">Chưa có tài khoản nhận tiền: hóa đơn sẽ chưa có mã VietQR.</p>
      )}
      <div className="mt-4">
        <BankAccountForm hasAccount={data.bankAccounts.length > 0} />
      </div>
    </>
  );
}
