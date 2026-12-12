import Link from "next/link";
import {
  Bell, CalendarClock, ChevronRight, Droplets, FileSignature, Gauge, QrCode, ReceiptText, Sparkles, Wallet, Wrench, Zap,
} from "lucide-react";
import { formatDate, formatDateTime, formatPeriod, formatRelative, formatVND, INVOICE_STATUS, MAINTENANCE_STATUS, UTILITY_LABEL } from "@smarthost/shared";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { StatusBadge, StatusIcon } from "@/components/ui/badge";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { Stagger } from "@/components/motion/stagger";
import { LogoMark } from "@/components/brand/logo-mark";
import { VerifiedBadge } from "@/components/ui/seal";
import { EmptyState } from "@/components/ui/states";
import { HeroCard, HeroChip } from "@/components/ui/hero-card";
import { buttonVariants } from "@/components/ui/button";
import { PortalShortcut, SeeAll } from "@/components/portal/portal-ui";
import { CategoryTile } from "@/components/portal/category-tile";
import { tenantContext } from "@/lib/page";
import { isBankMatched, sealTime } from "@/lib/payments";
import { cn } from "@/lib/utils";

export const metadata = { title: "Cổng người thuê" };

const OPEN_REPAIR = new Set(["open", "assigned", "in_progress"]);
const DAY = 86_400_000;

/** Whole days from today (VN) to the due date: positive = days left, negative = days late. */
function daysToDue(due: string) {
  return Math.ceil((new Date(`${due}T23:59:59+07:00`).getTime() - Date.now()) / DAY) - 1;
}

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, timeZone: "Asia/Ho_Chi_Minh" }).format(new Date()));
  return h < 11 ? "Chào buổi sáng" : h < 14 ? "Chào buổi trưa" : h < 18 ? "Chào buổi chiều" : "Chào buổi tối";
}

export default async function PortalHome() {
  const { user, ds } = await tenantContext();
  const [home, payments, repairs] = await Promise.all([ds.getTenantHome(user.id), ds.listTenantPayments(user.id), ds.listTenantMaintenance(user.id)]);
  if (!home) {
    return <EmptyState icon={FileSignature} title="Chưa liên kết phòng thuê" description="Nhờ chủ nhà thêm bạn vào hợp đồng để xem hóa đơn và báo sửa chữa." />;
  }
  const inv = home.currentInvoice;
  const due = home.outstandingAmount;
  // Verified badge only for a fully paid current invoice whose money was bank-matched by the system.
  const matched =
    inv && inv.status === "paid"
      ? payments.filter((p) => p.invoice_id === inv.id && isBankMatched(p)).sort((a, b) => b.paid_at.localeCompare(a.paid_at))[0]
      : undefined;
  const left = inv?.due_date ? daysToDue(inv.due_date) : null;
  const late = left !== null && left < 0;
  const openRepairs = repairs.filter((m) => OPEN_REPAIR.has(m.status));
  const firstName = home.tenant.full_name.trim().split(/\s+/).at(-1);

  const shortcuts = [
    { href: "/portal/invoices", label: "Hóa đơn", icon: ReceiptText, tone: "teal" as const },
    { href: "/portal/maintenance", label: "Báo sửa chữa", icon: Wrench, tone: "red" as const, count: home.openMaintenance },
    { href: "/portal/contract", label: "Hợp đồng", icon: FileSignature, tone: "sky" as const },
    { href: "/portal/utilities", label: "Điện nước", icon: Gauge, tone: "coral" as const },
    { href: "/portal/notifications", label: "Thông báo", icon: Bell, tone: "amber" as const, count: home.unreadNotifications },
    { href: "/portal/payments", label: "Lịch sử trả tiền", icon: Wallet, tone: "green" as const },
  ];

  return (
    <div className="space-y-6">
      <header className="animate-fade-up">
        <p className="text-[15px] font-semibold text-secondary">{greeting()},</p>
        <h1 className="font-display text-[30px] font-extrabold leading-tight tracking-tight text-primary sm:text-[36px]">{firstName}</h1>
        {home.room ? (
          <p className="mt-0.5 text-base text-muted-foreground-subtle">
            Phòng {home.room.code} · {home.room.propertyName}
          </p>
        ) : null}
      </header>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        {/* This month's bill — the one thing a tenant opens the app for */}
        <HeroCard className="relative overflow-hidden p-6 sm:p-7" aria-labelledby="bill-title">
          <div className="relative flex flex-wrap items-center justify-between gap-2">
            <h2 id="bill-title" className="flex items-center gap-2 text-[15px] font-semibold text-hero-muted">
              <ReceiptText className="size-5" aria-hidden />
              {inv ? `Hóa đơn ${formatPeriod(inv.period).toLocaleLowerCase("vi-VN")}` : "Hóa đơn tháng này"}
            </h2>
            {inv ? (
              <HeroChip>
                <StatusIcon tone={INVOICE_STATUS[inv.status].tone} className="size-4" />
                {INVOICE_STATUS[inv.status].label}
              </HeroChip>
            ) : null}
          </div>
          {!inv ? (
            <p className="relative py-6 text-[19px] font-semibold text-hero-foreground">Chưa có hóa đơn. Chủ nhà sẽ gửi khi đến kỳ.</p>
          ) : due > 0 ? (
            <div className="relative">
              <p className="mt-4 text-[14px] text-hero-muted">Cần thanh toán</p>
              <p className="font-display text-[42px] font-extrabold leading-none tracking-tight tabular-nums text-hero-foreground sm:text-[52px]">
                <AnimatedNumber value={due} />
              </p>
              {inv.due_date ? (
                <p className="mt-3">
                  <HeroChip className={cn(late && "bg-danger text-danger-foreground ring-danger")}>
                    <CalendarClock className="size-4" aria-hidden />
                    Hạn {formatDate(inv.due_date)}
                    {left === null ? "" : late ? ` · quá hạn ${-left} ngày` : left === 0 ? " · hôm nay" : ` · còn ${left} ngày`}
                  </HeroChip>
                </p>
              ) : null}
              <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
                <Link href={`/portal/invoices/${inv.id}#pay`} className={cn(buttonVariants({ variant: "hero", size: "xl" }), "w-full sm:w-auto")}>
                  <QrCode className="size-5!" aria-hidden /> Thanh toán bằng QR
                </Link>
                <Link
                  href={`/portal/invoices/${inv.id}`}
                  className="inline-flex min-h-12 items-center justify-center gap-1 rounded-2xl px-4 text-[15px] font-semibold text-hero-foreground ring-1 ring-inset ring-hero-foreground/30 hover:bg-hero-foreground/10"
                >
                  Xem chi tiết <ChevronRight className="size-4" aria-hidden />
                </Link>
              </div>
            </div>
          ) : (
            <div className="relative">
              <p className="mt-4 flex items-center gap-3 font-display text-[32px] font-extrabold leading-tight text-hero-foreground sm:text-[38px]">
                {/* quiet success: the window turns green and a check draws in, once */}
                <span className="grid size-14 place-items-center rounded-2xl bg-surface">
                  <LogoMark variant="success" className="size-10" />
                </span>
                Đã đóng đủ
              </p>
              <p className="mt-2 text-[17px] tabular-nums text-hero-muted">{formatVND(inv.total_amount)}</p>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                {matched ? (
                  <VerifiedBadge tone="info" label={`Đã xác minh ngân hàng lúc ${formatDateTime(matched.paid_at)}`} className="bg-surface">
                    Đã xác minh ngân hàng · {sealTime(formatDateTime(matched.paid_at))}
                  </VerifiedBadge>
                ) : null}
                <Link href={`/portal/invoices/${inv.id}`} className={buttonVariants({ variant: "hero" })}>
                  Xem hóa đơn
                </Link>
              </div>
            </div>
          )}
        </HeroCard>

        {/* AI assistant — warm mint card */}
        <Link
          href="/portal/assistant"
          className="motion-press motion-lift group relative flex flex-col justify-between gap-4 overflow-hidden rounded-3xl border border-brand/25 bg-brand-soft p-6 shadow-card"
        >
          <span aria-hidden className="absolute -right-8 -top-8 size-36 rounded-full bg-brand-bright/25 transition-transform duration-(--dur-slow) group-hover:scale-110" />
          <span className="relative grid size-12 place-items-center rounded-2xl bg-secondary text-secondary-foreground shadow-button">
            <Sparkles className="size-6" aria-hidden />
          </span>
          <span className="relative">
            <span className="block font-display text-xl font-extrabold text-primary">Hỏi Trợ lý Homi</span>
            <span className="mt-1 block text-[15px] text-muted-foreground-subtle">“Tháng này mình phải đóng bao nhiêu?” — hỏi bằng lời thường, trả lời ngay.</span>
          </span>
          <span className="relative inline-flex items-center gap-1 text-[15px] font-bold text-secondary-hover">
            Bắt đầu hỏi <ChevronRight className="size-4 transition-transform group-hover:translate-x-1" aria-hidden />
          </span>
        </Link>
      </div>

      <nav aria-label="Lối tắt">
        <Stagger as="ul" className="grid grid-cols-3 gap-3 lg:grid-cols-6">
          {shortcuts.map((s) => (
            <li key={s.href}>
              <PortalShortcut {...s} />
            </li>
          ))}
        </Stagger>
      </nav>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>
              <IconTile icon={Wrench} tone="red" size="sm" /> Sửa chữa của bạn
            </CardTitle>
            <SeeAll href="/portal/maintenance" />
          </CardHeader>
          {openRepairs.length === 0 ? (
            <EmptyState
              compact
              icon={Wrench}
              title="Không có việc đang sửa"
              description="Có gì hỏng, báo ngay để chủ nhà xử lý."
              action={<Link href="/portal/maintenance" className={buttonVariants({ variant: "soft" })}>Báo sửa chữa</Link>}
            />
          ) : (
            <Stagger as="ul" className="divide-y divide-border px-5 pb-3">
              {openRepairs.slice(0, 4).map((m) => (
                <li key={m.id} className="flex items-center gap-3 py-3.5">
                  <CategoryTile category={m.category} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-semibold">{m.title}</span>
                    <span className="block text-[13px] text-muted-foreground">{formatRelative(m.created_at)}</span>
                  </span>
                  <StatusBadge status={m.status} map={MAINTENANCE_STATUS} />
                </li>
              ))}
            </Stagger>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              <IconTile icon={Gauge} tone="coral" size="sm" /> Điện nước gần nhất
            </CardTitle>
            <SeeAll href="/portal/utilities" />
          </CardHeader>
          <dl className="grid grid-cols-2 gap-3 px-5 pb-5 pt-3">
            {(["electricity", "water"] as const).map((t) => {
              const r = home.latestReadings[t];
              const elec = t === "electricity";
              const used = r ? (r.meter_reset ? r.current_value : r.current_value - r.previous_value) : 0;
              return (
                <div key={t} className={cn("rounded-2xl p-4 ring-1 ring-inset", elec ? "bg-coral-soft ring-coral/20" : "bg-info-soft ring-info/20")}>
                  <dt className={cn("flex items-center gap-2 text-[15px] font-semibold", elec ? "text-coral-strong" : "text-info-strong")}>
                    {elec ? <Zap className="size-5" aria-hidden /> : <Droplets className="size-5" aria-hidden />}
                    {UTILITY_LABEL[t].label}
                  </dt>
                  <dd className="mt-2 whitespace-nowrap tabular-nums text-foreground">
                    {r ? (
                      <>
                        <span className="font-display text-[28px] font-extrabold">{used.toLocaleString("vi-VN")}</span> <span className="text-[15px]">{UTILITY_LABEL[t].unit}</span>
                        <span className="block text-[13px] text-muted-foreground-subtle">{formatPeriod(r.period)}</span>
                      </>
                    ) : (
                      <span className="text-[15px] text-muted-foreground-subtle">Chưa có chỉ số</span>
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        </Card>
      </div>
    </div>
  );
}
