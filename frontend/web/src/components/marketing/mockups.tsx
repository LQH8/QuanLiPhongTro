import * as React from "react";
import { BadgeCheck, Droplets, Gauge, ReceiptText, Sparkles, Wallet, Wrench, Zap } from "lucide-react";
import { formatVND } from "@smarthost/shared";
import { IconTile, type TileTone } from "@/components/ui/icon-tile";
import { cn } from "@/lib/utils";

/*
 * Illustrations for the landing page. Every figure here is sample data and each mockup carries a visible
 * "Minh họa" caption; the shapes reuse the real product pieces (tiles, room chips, verified pill).
 */

/** Decorative QR-like grid (not a scannable code): 21×21 modules with the three finder squares. */
export function FauxQr({ className, seed = 7 }: { className?: string; seed?: number }) {
  const cells = React.useMemo(() => {
    let s = seed;
    const rand = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    const out: Array<[number, number]> = [];
    const inFinder = (x: number, y: number) => (x < 8 && y < 8) || (x > 12 && y < 8) || (x < 8 && y > 12);
    for (let y = 0; y < 21; y++) for (let x = 0; x < 21; x++) if (!inFinder(x, y) && rand() > 0.52) out.push([x, y]);
    return out;
  }, [seed]);
  const finder = (x: number, y: number) => (
    <g key={`${x}-${y}`}>
      <rect x={x} y={y} width={7} height={7} rx={1.6} className="fill-primary" />
      <rect x={x + 1} y={y + 1} width={5} height={5} rx={1.1} className="fill-surface" />
      <rect x={x + 2} y={y + 2} width={3} height={3} rx={0.8} className="fill-primary" />
    </g>
  );
  return (
    <svg viewBox="-1 -1 23 23" className={className} aria-hidden>
      <rect x={-1} y={-1} width={23} height={23} rx={2.5} className="fill-surface" />
      {cells.map(([x, y]) => (
        <rect key={`${x}.${y}`} x={x + 0.08} y={y + 0.08} width={0.84} height={0.84} rx={0.22} className="fill-primary" />
      ))}
      {finder(0, 0)}
      {finder(14, 0)}
      {finder(0, 14)}
    </svg>
  );
}

const TILES: Array<[string, string, typeof Gauge, TileTone]> = [
  ["Điện nước", "Còn 2 phòng", Gauge, "coral"],
  ["Hóa đơn", "Tháng 12", ReceiptText, "teal"],
  ["Thu tiền", "3 chưa đóng", Wallet, "green"],
  ["Sửa chữa", "2 việc mới", Wrench, "red"],
];

/** Hero mockup: the owner's home screen plus two floating "moments" (bank match, AI answer). */
export function ProductPreview() {
  const unpaid: Array<[string, string, number, string, "danger" | "warning"]> = [
    ["A203", "Vũ Thu Mai", 3250000, "Quá hạn 2 ngày", "danger"],
    ["B105", "Đỗ Tuấn", 2900000, "Hạn 15/12", "warning"],
  ];
  return (
    <figure aria-label="Minh họa trang chủ của chủ nhà, dữ liệu mẫu" className="relative mx-auto w-full max-w-[34rem] pb-2 pt-[4.75rem] sm:pb-12">
      <div className="rounded-[28px] bg-surface p-3.5 text-foreground shadow-pop ring-1 ring-hero-foreground/20 sm:p-4">
        <div className="flex items-center justify-between gap-3 px-1 pb-3">
          <div>
            <p className="font-display text-lg font-extrabold tracking-tight text-primary">Chào Khoa</p>
            <p className="text-[13px] text-muted-foreground">Tháng 12/2026 · 21/24 phòng</p>
          </div>
          <span className="relative grid size-12 place-items-center rounded-full bg-brand-soft text-[13px] font-bold tabular-nums text-brand-strong ring-4 ring-inset ring-brand/30">88%</span>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {TILES.map(([label, note, icon, tone]) => (
            <div key={label} className="flex flex-col items-center gap-1.5 rounded-2xl border border-border bg-surface px-1 py-3 text-center">
              <IconTile icon={icon} tone={tone} size="sm" />
              <span className="text-[12px] font-semibold leading-tight sm:text-[13px]">{label}</span>
              <span className="hidden text-[12px] leading-tight text-muted-foreground sm:block">{note}</span>
            </div>
          ))}
        </div>
        <div className="mt-2.5 rounded-2xl border border-border px-4 py-3">
          <p className="flex items-center gap-2 text-[15px] font-semibold">
            Chưa đóng tiền <span className="rounded-full bg-danger-soft px-2 py-0.5 text-[12px] font-bold text-danger-strong">3</span>
          </p>
          <ul className="mt-1 divide-y divide-border">
            {unpaid.map(([room, name, amount, note, tone]) => (
              <li key={room} className="flex items-center gap-3 py-2.5">
                <span className="inline-flex h-10 min-w-12 items-center justify-center rounded-xl bg-primary-soft px-2 text-sm font-bold text-primary">{room}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{name}</span>
                  <span className={cn("block text-[13px] font-medium", tone === "danger" ? "text-danger-strong" : "text-warning-strong")}>{note}</span>
                </span>
                <span className="whitespace-nowrap text-[15px] font-bold tabular-nums">{formatVND(amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* floating moment: the bank confirmed a transfer — sits in the figure's top padding, above the card (not over "Chào Khoa") */}
      <div className="absolute -left-2 top-0 animate-float sm:-left-8">
        <div className="flex items-center gap-2.5 rounded-2xl bg-surface px-3 py-2.5 text-foreground shadow-pop ring-1 ring-border">
          <span className="grid size-9 place-items-center rounded-xl bg-success-soft text-success-strong">
            <Wallet className="size-[18px]" aria-hidden />
          </span>
          <span>
            <span className="block text-[15px] font-bold tabular-nums text-success-strong">+{formatVND(3788800)}</span>
            <span className="shine mt-0.5 inline-flex items-center gap-1 rounded-full bg-info-soft px-2 py-0.5 text-[12px] font-semibold text-info-strong">
              <BadgeCheck className="size-3.5" aria-hidden /> Đã xác minh ngân hàng
            </span>
          </span>
        </div>
      </div>

      {/* floating moment: the AI assistant answers */}
      <div className="absolute -right-1 bottom-0 hidden max-w-[17rem] animate-float sm:block [animation-delay:1.4s] sm:-right-6">
        <div className="rounded-2xl bg-sidebar px-3.5 py-3 text-sidebar-foreground shadow-pop">
          <p className="flex items-center gap-1.5 text-[12px] font-bold text-sidebar-pill">
            <Sparkles className="size-3.5" aria-hidden /> Trợ lý Homi
          </p>
          <p className="mt-1 text-[13px] leading-snug text-sidebar-strong">3 phòng chưa đóng tiền tháng 12, tổng {formatVND(9425000)}. Gửi nhắc nhở?</p>
        </div>
      </div>
      <figcaption className="sr-only">Minh họa · dữ liệu mẫu</figcaption>
    </figure>
  );
}

/** Step visual 1: a meter reading suggested by OCR, confirmed by a person. */
export function MeterMock() {
  return (
    <div className="space-y-2">
      {([
        ["Điện", Zap, "coral", "1.284", "1.392", "kWh", 96],
        ["Nước", Droplets, "sky", "312", "316", "m³", 91],
      ] as const).map(([label, Icon, tone, before, after, unit, conf]) => (
        <div key={label} className="flex items-center gap-3 rounded-xl bg-surface px-3 py-2.5 ring-1 ring-border">
          <IconTile icon={Icon} tone={tone} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="text-[13px] text-muted-foreground">
              {label} · <span className="tabular-nums">{before}</span> → <span className="font-bold tabular-nums text-foreground">{after}</span> {unit}
            </p>
            <div className="mt-1 flex items-center gap-2">
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-muted">
                <span className={cn("block h-full rounded-full", tone === "coral" ? "bg-coral" : "bg-info")} style={{ width: `${conf}%` }} />
              </span>
              <span className="text-[12px] font-semibold tabular-nums text-muted-foreground-subtle">AI {conf}%</span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Step visual 2: the invoice computes itself (receipt look). */
export function InvoiceMock() {
  const rows: Array<[string, number]> = [
    ["Tiền phòng", 3200000],
    ["Điện 108 kWh", 378000],
    ["Nước 4 m³", 100000],
    ["Wi-Fi, rác", 110000],
  ];
  return (
    <div className="receipt-edge rounded-t-xl bg-surface px-3.5 pt-3 ring-1 ring-border">
      <p className="flex items-center justify-between text-[13px] font-semibold text-muted-foreground">
        <span>HD-2612-A203</span>
        <span>Tháng 12</span>
      </p>
      <ul className="mt-2 space-y-1 text-[13px]">
        {rows.map(([k, v]) => (
          <li key={k} className="flex justify-between gap-2">
            <span className="text-muted-foreground-subtle">{k}</span>
            <span className="tabular-nums">{formatVND(v)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 flex justify-between border-t border-dashed border-border-strong pt-2 text-[15px] font-bold">
        <span>Tổng</span>
        <span className="tabular-nums text-primary">{formatVND(3788000)}</span>
      </p>
    </div>
  );
}

/** Step visual 3: VietQR with the exact amount and a scan beam (beam stops under reduced motion). */
export function QrMock() {
  return (
    <div className="flex flex-col items-center gap-2.5 rounded-xl bg-surface p-3 text-center ring-1 ring-border">
      <div className="relative size-28 shrink-0 overflow-hidden rounded-lg [--scan-distance:104px]">
        <FauxQr className="size-full" />
        <span aria-hidden className="absolute inset-x-1 top-1 h-0.5 animate-scan-loop rounded-full bg-info shadow-[0_0_12px_2px] shadow-info/60" />
      </div>
      <div className="text-[13px]">
        <p className="font-display text-lg font-extrabold tabular-nums text-info-strong">{formatVND(3788000)}</p>
        <p className="text-muted-foreground">Nội dung: HOMI A203</p>
      </div>
    </div>
  );
}

/** Step visual 4: SePay reports the transfer; the invoice turns paid by itself. */
export function PaidMock() {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3 rounded-xl bg-surface px-3 py-2.5 ring-1 ring-border">
        <span className="inline-flex h-10 min-w-12 items-center justify-center rounded-xl bg-success-soft px-2 text-sm font-bold text-success-strong">A203</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-bold tabular-nums text-success-strong">+{formatVND(3788000)}</span>
          <span className="block text-[12px] text-muted-foreground">09:42 · VCB → MB</span>
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <span className="shine inline-flex items-center gap-1 rounded-full bg-info-soft px-2.5 py-1 text-[12px] font-semibold text-info-strong ring-1 ring-inset ring-info/20">
          <BadgeCheck className="size-3.5" aria-hidden /> Đã xác minh ngân hàng
        </span>
        <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-[12px] font-semibold text-success-strong ring-1 ring-inset ring-success/20">
          <BadgeCheck className="size-3.5" aria-hidden /> Đã thanh toán
        </span>
      </div>
    </div>
  );
}
