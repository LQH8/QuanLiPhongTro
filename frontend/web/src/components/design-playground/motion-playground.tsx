"use client";

import * as React from "react";
import { motion } from "motion/react";
import { toast } from "sonner";
import { bezier, distance, duration, easing, pressScale, spring, stagger, type EasingName } from "@smarthost/config";
import { INVOICE_STATUS } from "@smarthost/shared";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { AnimatedStatusBadge } from "@/components/motion/animated-status-badge";
import { ProgressFill } from "@/components/motion/progress-fill";
import { Stagger } from "@/components/motion/stagger";
import { useMotionPreference } from "@/components/motion/motion-provider";
import { LogoMark, type LogoMarkVariant } from "@/components/brand/logo-mark";
import { useReducedMotionPreference } from "@/components/marketing/use-media-query";
import { Button, useSuccessFlash } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { easingFn, prefersReducedMotion, type MotionPreference } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { DemoSection, TokenChip, useReplay } from "./playground-ui";

const ms = (n: number) => n / 1000;

/* ── Reduced-motion switch ───────────────────────────────────────────────────────────────────────────────── */
const PREFS: Array<[MotionPreference, string]> = [
  ["system", "Theo máy"],
  ["reduce", "Giảm"],
  ["full", "Đầy đủ"],
];

function MotionSwitch() {
  const { preference, setPreference } = useMotionPreference();
  const reduced = useReducedMotionPreference();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <fieldset data-testid="motion-pref">
        <legend className="sr-only">Hiệu ứng chuyển động</legend>
        <div className="inline-flex rounded-lg border border-border-strong bg-surface p-1 shadow-card">
          {PREFS.map(([value, label]) => (
            <label
              key={value}
              className={cn(
                "motion-press cursor-pointer rounded-md px-3.5 py-2 text-[15px] font-semibold transition-colors duration-[var(--dur-fast)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring",
                preference === value ? "bg-primary text-primary-foreground" : "text-muted-foreground-subtle hover:bg-surface-muted",
              )}
            >
              <input
                type="radio"
                name="motion-pref"
                value={value}
                checked={preference === value}
                onChange={() => setPreference(value)}
                className="sr-only"
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <p className="text-[15px] text-muted-foreground-subtle" aria-live="polite" data-testid="motion-state">
        Đang dùng: <span className="font-semibold text-foreground">{reduced ? "giảm chuyển động" : "đầy đủ hiệu ứng"}</span>
      </p>
    </div>
  );
}

/* ── Durations ─────────────────────────────────────────────────────────────────────────────────────────── */
function Durations() {
  const [run, replay] = useReplay();
  return (
    <DemoSection id="durations" title="Thời lượng" note="Mỗi thanh chạy đúng thời lượng của token, đường cong standard." onReplay={replay}>
      <ul className="space-y-2.5" data-testid="durations" key={run}>
        {(Object.entries(duration) as Array<[keyof typeof duration, number]>).map(([name, value]) => (
          <li key={name} className="grid grid-cols-[8.5rem_4.5rem_minmax(0,1fr)] items-center gap-3 text-sm">
            <span className="truncate font-medium text-foreground">{name}</span>
            <TokenChip>{value} ms</TokenChip>
            <span className="h-2 overflow-hidden rounded-full bg-surface-muted">
              <motion.span
                className="block h-full origin-left rounded-full bg-brand"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: ms(value), ease: bezier.standard }}
              />
            </span>
          </li>
        ))}
      </ul>
    </DemoSection>
  );
}

/* ── Easing curves ─────────────────────────────────────────────────────────────────────────────────────── */
/** Plot runs over the longest single-shot token so the curve's shape is easy to follow. */
const PLOT_MS = duration.logoIntro;

function useProgress(totalMs: number): [number, () => void] {
  const [t, setT] = React.useState(0);
  const raf = React.useRef(0);
  const start = React.useCallback(() => {
    cancelAnimationFrame(raf.current);
    let t0: number | null = null;
    const reduce = prefersReducedMotion();
    const tick = (now: number) => {
      if (reduce) {
        setT(1);
        return;
      }
      t0 ??= now;
      const p = Math.min(1, (now - t0) / totalMs);
      setT(p);
      if (p < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }, [totalMs]);
  React.useEffect(() => {
    start();
    return () => cancelAnimationFrame(raf.current);
  }, [start]);
  return [t, start];
}

function EasingPlot({ name, t }: { name: EasingName; t: number }) {
  const [x1, y1, x2, y2] = bezier[name];
  const p = easingFn(name)(t);
  const S = 100;
  return (
    <figure className="min-w-0 rounded-lg border border-border bg-background p-3" data-testid={`easing-${name}`}>
      <svg viewBox="-6 -6 112 112" className="aspect-square w-full" aria-hidden>
        <path d={`M0 ${S}H${S}M0 0V${S}`} strokeWidth={1} className="fill-none stroke-border-strong" />
        <path d={`M0 ${S}L${S} 0`} strokeWidth={1} strokeDasharray="3 3" className="fill-none stroke-border" />
        <path
          d={`M0 ${S}C${x1 * S} ${S - y1 * S} ${x2 * S} ${S - y2 * S} ${S} 0`}
          strokeWidth={2.5}
          strokeLinecap="round"
          className="fill-none stroke-brand"
        />
        <circle cx={t * S} cy={S - p * S} r={4.5} className="fill-primary" />
      </svg>
      {/* the same progress as a horizontal move: what the user actually sees on screen */}
      <div className="relative mt-2 h-3 rounded-full bg-surface-muted" aria-hidden>
        <span className="absolute top-0 size-3 rounded-full bg-brand" style={{ left: `calc(${p * 100}% - ${p * 0.75}rem)` }} />
      </div>
      <figcaption className="mt-2">
        <span className="block text-sm font-semibold text-foreground">{name}</span>
        <TokenChip>{easing[name]}</TokenChip>
      </figcaption>
    </figure>
  );
}

function Easings() {
  const [t, replay] = useProgress(PLOT_MS);
  return (
    <DemoSection id="easing" title="Đường cong" note={`Chấm chạy theo đường cong trong ${PLOT_MS} ms; thanh dưới là chuyển động thực tế.`} onReplay={replay}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {(Object.keys(bezier) as EasingName[]).map((n) => (
          <EasingPlot key={n} name={n} t={t} />
        ))}
      </div>
    </DemoSection>
  );
}

/* ── Springs ───────────────────────────────────────────────────────────────────────────────────────────── */
function Springs() {
  const [right, setRight] = React.useState(false);
  return (
    <DemoSection
      id="springs"
      title="Lò xo"
      note="Kéo thả, sheet, drawer. Không nảy quá đà."
      actions={
        <Button variant="secondary" size="sm" onClick={() => setRight((r) => !r)} data-testid="spring-toggle">
          Đổi vị trí
        </Button>
      }
    >
      <div className="space-y-3">
        {(Object.keys(spring) as Array<keyof typeof spring>).map((name) => (
          <div key={name} className="grid grid-cols-[6rem_minmax(0,1fr)] items-center gap-3">
            <span className="text-sm">
              <span className="block font-medium text-foreground">{name}</span>
              <TokenChip>
                {spring[name].stiffness}/{spring[name].damping}
              </TokenChip>
            </span>
            <div className={cn("flex rounded-full bg-surface-muted p-1", right ? "justify-end" : "justify-start")}>
              <motion.span
                layout
                transition={{ type: "spring", ...spring[name] }}
                className="block size-8 rounded-full bg-brand"
                data-testid={`spring-${name}`}
              />
            </div>
          </div>
        ))}
      </div>
    </DemoSection>
  );
}

/* ── Stagger ───────────────────────────────────────────────────────────────────────────────────────────── */
const STAGGER_ITEMS = stagger.max + 4;

function StaggerDemo() {
  const [run, replay] = useReplay();
  return (
    <DemoSection
      id="stagger"
      title="Xuất hiện lần lượt"
      note={`${stagger.step} ms mỗi mục, tối đa ${stagger.max} mục; từ mục ${stagger.max + 1} hiện ngay.`}
      onReplay={replay}
    >
      <Stagger key={run} as="ul" className="grid grid-cols-4 gap-2 sm:grid-cols-8" data-testid="stagger-list">
        {Array.from({ length: STAGGER_ITEMS }, (_, i) => (
          <li
            key={i}
            className={cn(
              "flex h-12 items-center justify-center rounded-lg border text-sm font-semibold tabular-nums",
              i < stagger.max ? "border-brand/30 bg-brand-soft text-brand-strong" : "border-border bg-surface-muted text-muted-foreground-subtle",
            )}
          >
            {i + 1}
          </li>
        ))}
      </Stagger>
    </DemoSection>
  );
}

/* ── Logo ──────────────────────────────────────────────────────────────────────────────────────────────── */
const LOGO_VARIANTS: Array<[LogoMarkVariant, string]> = [
  ["draw", "Mở đầu (vẽ nét)"],
  ["loader", "Đang tải"],
  ["success", "Thành công"],
  ["static", "Tĩnh"],
];

function LogoDemo() {
  const [run, replay] = useReplay();
  return (
    <DemoSection id="logo" title="Logo Homi" note={`Vẽ nét ${duration.logoIntro} ms, nhịp tải ${duration.loaderPulse} ms.`} onReplay={replay}>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {LOGO_VARIANTS.map(([variant, label]) => (
          <li key={variant} className="flex flex-col items-center gap-2 rounded-lg border border-border bg-background px-3 py-4 text-center">
            <span className="inline-flex" data-testid={`logo-${variant}`}>
              <LogoMark key={`${variant}-${run}`} variant={variant} className="size-14 text-primary" />
            </span>
            <span className="text-sm font-medium text-foreground">{label}</span>
          </li>
        ))}
      </ul>
    </DemoSection>
  );
}

/* ── Numbers + progress ────────────────────────────────────────────────────────────────────────────────── */
/** Sample amounts from the landing-page mockup (illustrative). */
const AMOUNTS = [3_250_000, 3_788_800] as const;
const PERCENTS = [35, 80, 100] as const;

function NumberDemo() {
  const [run, replay] = useReplay();
  const [i, setI] = React.useState(0);
  return (
    <DemoSection
      id="count"
      title="Số tiền đếm lên"
      note={`${duration.count} ms; trình đọc màn hình luôn nhận số cuối.`}
      onReplay={replay}
      actions={
        <Button variant="secondary" size="sm" onClick={() => setI((n) => (n + 1) % AMOUNTS.length)}>
          Đổi số tiền
        </Button>
      }
    >
      <p className="text-[32px] font-semibold text-foreground" data-testid="count-up" data-value={AMOUNTS[i]}>
        <AnimatedNumber key={run} value={AMOUNTS[i]} />
      </p>
    </DemoSection>
  );
}

function ProgressDemo() {
  const [run, replay] = useReplay();
  const [i, setI] = React.useState(1);
  const percent = PERCENTS[i] ?? 0;
  return (
    <DemoSection
      id="progress"
      title="Thanh tiến độ"
      note={`Đầy từ 0 trong ${duration.fill} ms, trượt khi đổi giá trị.`}
      onReplay={replay}
      actions={
        <Button variant="secondary" size="sm" onClick={() => setI((n) => (n + 1) % PERCENTS.length)}>
          Đổi giá trị
        </Button>
      }
    >
      <div data-testid="progress-fill" data-value={percent}>
        <ProgressFill key={run} percent={percent} label="Tiến độ mẫu" tone={percent === 100 ? "success" : "brand"} className="h-3" />
        <p className="mt-2 text-sm tabular-nums text-muted-foreground-subtle">{percent}%</p>
      </div>
    </DemoSection>
  );
}

function SkeletonDemo() {
  return (
    <DemoSection id="skeleton" title="Khung chờ" note={`Dải sáng quét qua mỗi ${duration.shimmer} ms; dừng khi giảm chuyển động.`}>
      <div className="flex items-center gap-3" data-testid="skeleton-shimmer">
        <Skeleton className="size-11 rounded-lg" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/3" />
        </div>
      </div>
    </DemoSection>
  );
}

/* ── Controls: button, input, badge, toast, lift ───────────────────────────────────────────────────────── */
function ButtonDemo() {
  const [loading, setLoading] = React.useState(false);
  const [success, flash] = useSuccessFlash(duration.successHold);
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  React.useEffect(() => () => clearTimeout(timer.current), []);
  const save = () => {
    setLoading(true);
    // simulated request: loading, then the check holds for successHold, then the label returns
    timer.current = setTimeout(() => {
      setLoading(false);
      flash();
    }, duration.successHold);
  };
  return (
    <DemoSection id="button" title="Nút: đang lưu → xong" note={`Nhấn thu nhỏ còn ${pressScale}; dấu tích giữ ${duration.successHold} ms.`}>
      <Button onClick={save} loading={loading} success={success} data-testid="button-loading">
        Lưu chỉ số
      </Button>
    </DemoSection>
  );
}

const PHONE = /^0\d{9}$/;

function InputDemo() {
  const [value, setValue] = React.useState("09123");
  const [error, setError] = React.useState<string | undefined>(undefined);
  const [ok, setOk] = React.useState(false);
  const check = () => {
    setOk(false);
    if (PHONE.test(value)) {
      setError(undefined);
      setOk(true);
      return;
    }
    // clear first so the shake replays when the field was already invalid
    setError(undefined);
    requestAnimationFrame(() => setError("Số điện thoại cần 10 chữ số, bắt đầu bằng 0"));
  };
  return (
    <DemoSection id="input" title="Ô nhập báo lỗi" note={`Rung ngang ${distance.shake} px một lần; viền focus nở ra.`}>
      <div className="space-y-3" data-testid="input-shake">
        <FormField id="pg-phone" label="Số điện thoại" error={error}>
          <Input inputMode="tel" value={value} onChange={(e) => setValue(e.target.value)} />
        </FormField>
        <Button variant="secondary" onClick={check}>
          Kiểm tra
        </Button>
      </div>
      {ok ? (
        <p role="status" className="mt-2 text-sm font-medium text-success-strong">
          Hợp lệ
        </p>
      ) : null}
    </DemoSection>
  );
}

function BadgeDemo() {
  const [paid, setPaid] = React.useState(false);
  return (
    <DemoSection
      id="badge"
      title="Trạng thái đổi"
      note="Nhãn chữ + màu, vòng lan một lần khi đổi."
      actions={
        <Button variant="secondary" size="sm" onClick={() => setPaid((p) => !p)} data-testid="status-toggle">
          Đổi trạng thái
        </Button>
      }
    >
      <div data-testid="status-badge" data-status={paid ? "paid" : "issued"}>
        <AnimatedStatusBadge status={paid ? "paid" : "issued"} map={INVOICE_STATUS} />
      </div>
    </DemoSection>
  );
}

function ToastDemo() {
  const archive = () =>
    toast("Đã lưu trữ phòng A203", {
      action: { label: "Hoàn tác", onClick: () => toast.success("Đã hoàn tác") },
    });
  return (
    <DemoSection id="toast" title="Thông báo có Hoàn tác" note="Trượt vào, xếp chồng mềm (sonner).">
      <Button variant="secondary" onClick={archive} data-testid="toast-trigger">
        Lưu trữ phòng mẫu
      </Button>
    </DemoSection>
  );
}

function LiftDemo() {
  return (
    <DemoSection id="lift" title="Thẻ nhấc lên" note={`Rê chuột: nhấc ${distance.lift} px + bóng đậm hơn (${duration.fast} ms).`}>
      <div tabIndex={0} className="motion-lift rounded-xl border border-border bg-background p-4 shadow-card" data-testid="lift-card">
        <p className="text-[15px] font-semibold text-foreground">Phòng A203</p>
        <p className="text-sm text-muted-foreground-subtle">Thẻ mẫu</p>
      </div>
    </DemoSection>
  );
}

function ThemeNote() {
  return (
    <DemoSection id="theme" title="Đổi giao diện sáng/tối" note="Trong ứng dụng: nút đổi giao diện ở thanh trên.">
      <p className="text-[15px] text-foreground">
        Vòng tròn lan ra từ vị trí nút trong <TokenChip>{duration.slow} ms</TokenChip> (<TokenChip>emphasized</TokenChip>). Khi giảm
        chuyển động, giao diện đổi ngay.
      </p>
    </DemoSection>
  );
}

/* ── Page ──────────────────────────────────────────────────────────────────────────────────────────────── */
export function MotionPlayground() {
  return (
    <div className="space-y-4">
      <MotionSwitch />
      <Durations />
      <Easings />
      <div className="grid gap-4 lg:grid-cols-2">
        <Springs />
        <LogoDemo />
      </div>
      <StaggerDemo />
      <div className="grid gap-4 lg:grid-cols-2">
        <NumberDemo />
        <ProgressDemo />
        <ButtonDemo />
        <InputDemo />
        <BadgeDemo />
        <ToastDemo />
        <SkeletonDemo />
        <LiftDemo />
      </div>
      <ThemeNote />
    </div>
  );
}
