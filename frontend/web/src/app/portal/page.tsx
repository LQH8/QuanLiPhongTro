import Link from "next/link";
import {
  Bell, CalendarClock, ChevronRight, Droplets, FileSignature, Gauge, QrCode, ReceiptText, Sparkles, Wallet, Wrench, Zap,
} from "lucide-react";
import { calcConsumption, displayInvoiceStatus, formatDate, formatDateTime, formatNumber, formatInvoicePeriod, formatPeriod, formatRelative, formatVND, invoiceDaysToDue, MAINTENANCE_STATUS, UTILITY_LABEL } from "@smarthost/shared";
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
import { getMyInvitations } from "@/lib/invitations";
import { LandlordCard } from "@/components/portal/landlord-card";
import { landlordContactsAction } from "@/lib/server/handover-actions";
import { InvitationList } from "@/components/shared/invitation-list";
import { isAiConfigured } from "@/lib/env";
import type { InvoiceStatus } from "@smarthost/types";
import { isBankMatched, sealTime } from "@/lib/payments";
import { cn, greeting } from "@/lib/utils";

export const metadata = { title: "Cổng người thuê" };

const OPEN_REPAIR = new Set(["open", "assigned", "in_progress"]);

function mostUrgentInvoice<T extends { status: InvoiceStatus; due_date: string | null; outstandingAmount: number; period: string }>(list: T[]): T | undefined {
  const open = list.filter((i) => i.outstandingAmount > 0 && i.status !== "void" && i.status !== "draft");
  const rank = (i: T) => (displayInvoiceStatus(i).status === "overdue" ? 0 : 1);
  return open.sort((a, b) => rank(a) - rank(b) || (a.due_date ?? a.period).localeCompare(b.due_date ?? b.period))[0];
}

export default async function PortalHome() {
  const { user, ds } = await tenantContext();
  const [home, payments, repairs, invoices, contacts] = await Promise.all([
    ds.getTenantHome(user.id),
    ds.listTenantPayments(user.id),
    ds.listTenantMaintenance(user.id),
    ds.listTenantInvoices(user.id),
    landlordContactsAction(),
  ]);
  if (!home) {
    // Signed up as a renter but not linked yet: the owner's invitation (to this confirmed email) links the account.
    const invitations = (await getMyInvitations()).filter((i) => i.kind === "tenant");
    return (
      <div className="mx-auto w-full max-w-xl space-y-4">
        <EmptyState
          icon={FileSignature}
          title="Chưa liên kết phòng thuê"
          description={
            invitations.length
              ? "Chủ nhà đã mời bạn. Nhận lời mời bên dưới để xem phòng, hóa đơn và báo sửa chữa."
              : "Nhờ chủ nhà gửi lời mời tới email bạn dùng để đăng nhập (email đã xác nhận), rồi tải lại trang này."
          }
        />
        {invitations.length ? <InvitationList items={invitations} /> : null}
      </div>
    );
  }
  // The bill card shows the most urgent unpaid invoice: an overdue one first (oldest due date), else the next one due.
  // So a renter who still owes last month sees "Quá hạn" here, not this month's "Chờ thanh toán".
  const inv = mostUrgentInvoice(invoices) ?? home.currentInvoice;
  // the big number is what THIS card's QR collects (the shown invoice); the total across invoices is a second line
  const due = inv ? Math.max(Number(inv.total_amount) - Number(inv.paid_amount), 0) : 0;
  const totalOwed = home.outstandingAmount;
  // Verified badge only for a fully paid current invoice whose money was bank-matched by the system.
  const matched =
    inv && inv.status === "paid"
      ? payments.filter((p) => p.invoice_id === inv.id && isBankMatched(p)).sort((a, b) => b.paid_at.localeCompare(a.paid_at))[0]
      : undefined;
  // Badge + due chip come from one rule (same as the overdue job), so the chip never says "Chờ thanh toán" next to "quá hạn".
  const shown = inv ? displayInvoiceStatus(inv) : null;
  const left = invoiceDaysToDue(inv?.due_date);
  const late = shown?.status === "overdue";
  const aiOn = isAiConfigured();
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
              {inv ? `Hóa đơn ${formatInvoicePeriod(inv).toLocaleLowerCase("vi-VN")}` : "Hóa đơn tháng này"}
            </h2>
            {shown ? (
              <HeroChip tone={late ? "danger" : "default"}>
                <StatusIcon tone={shown.tone} className="size-4" />
                {shown.label}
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
              {totalOwed > due ? (
                <p className="mt-2 text-[15px] font-semibold text-hero-muted">
                  Tổng còn nợ {formatVND(totalOwed)} ·{" "}
                  <Link href="/portal/invoices" className="underline underline-offset-2 hover:text-hero-foreground">
                    xem các hóa đơn
                  </Link>
                </p>
              ) : null}
              {inv.due_date ? (
                <p className="mt-3">
                  <HeroChip tone={late ? "danger" : "default"}>
                    <CalendarClock className="size-4" aria-hidden />
                    Hạn {formatDate(inv.due_date)}
                    {left === null ? "" : late ? ` · quá hạn ${shown?.overdueDays ?? 0} ngày` : left === 0 ? " · hôm nay" : left > 0 ? ` · còn ${left} ngày` : ""}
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

        {/* Shortcuts sit next to the bill on desktop, right under it on phones — bill + shortcuts come first. */}
        <nav aria-label="Lối tắt">
          <Stagger as="ul" className="grid h-full grid-cols-3 gap-3">
            {shortcuts.map((s) => (
              <li key={s.href}>
                <PortalShortcut {...s} />
              </li>
            ))}
          </Stagger>
        </nav>
      </div>

      <LandlordCard contact={contacts.ok ? contacts.data.find((x) => x.contractId === home.contract?.id) : undefined} />

      {/* Assistant: a compact row below the shortcuts, and only when the assistant is actually configured. */}
      {aiOn ? (
        <Link
          href="/portal/assistant"
          className="motion-press group flex min-h-16 items-center gap-3.5 rounded-2xl border border-brand/25 bg-brand-soft px-4 py-3 shadow-card hover:border-brand/45"
        >
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-secondary text-secondary-foreground">
            <Sparkles className="size-5" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-display text-[17px] font-bold text-primary">Hỏi Trợ lý Homi</span>
            <span className="block truncate text-[14px] text-muted-foreground-subtle">“Tháng này mình phải đóng bao nhiêu?” — hỏi bằng lời thường</span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-secondary transition-transform group-hover:translate-x-1" aria-hidden />
        </Link>
      ) : null}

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
              const used = r ? calcConsumption(r) : 0;
              return (
                <div key={t} className={cn("rounded-2xl p-4 ring-1 ring-inset", elec ? "bg-coral-soft ring-coral/20" : "bg-info-soft ring-info/20")}>
                  <dt className={cn("flex items-center gap-2 text-[15px] font-semibold", elec ? "text-coral-strong" : "text-info-strong")}>
                    {elec ? <Zap className="size-5" aria-hidden /> : <Droplets className="size-5" aria-hidden />}
                    {UTILITY_LABEL[t].label}
                  </dt>
                  <dd className="mt-2 whitespace-nowrap tabular-nums text-foreground">
                    {r ? (
                      <>
                        <span className="font-display text-[28px] font-extrabold">{formatNumber(used)}</span> <span className="text-[15px]">{UTILITY_LABEL[t].unit}</span>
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
