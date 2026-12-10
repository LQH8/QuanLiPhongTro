import Link from "next/link";
import { Bell, FileSignature, Gauge, QrCode, ReceiptText, Wallet, Wrench, Zap, Droplets } from "lucide-react";
import { formatDate, formatDateTime, formatPeriod, formatRelative, formatVND, INVOICE_STATUS, MAINTENANCE_STATUS, UTILITY_LABEL } from "@smarthost/shared";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { StatusBadge } from "@/components/ui/badge";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { AnimatedStatusBadge } from "@/components/motion/animated-status-badge";
import { Stagger } from "@/components/motion/stagger";
import { LogoMark } from "@/components/brand/logo-mark";
import { VerifiedBadge } from "@/components/ui/seal";
import { EmptyState } from "@/components/ui/states";
import { buttonVariants } from "@/components/ui/button";
import { PortalShortcut, SeeAll } from "@/components/portal/portal-ui";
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

export default async function PortalHome() {
  const { user, ds } = await tenantContext();
  const [home, payments, repairs] = await Promise.all([ds.getTenantHome(user.id), ds.listTenantPayments(user.id), ds.listTenantMaintenance(user.id)]);
  if (!home) {
    return <EmptyState icon={FileSignature} title="Chưa liên kết phòng thuê" description="Nhờ chủ nhà thêm bạn vào hợp đồng." />;
  }
  const inv = home.currentInvoice;
  const due = home.outstandingAmount;
  // Verified badge only for a fully paid current invoice whose money was bank-matched by the system.
  const matched =
    inv && inv.status === "paid"
      ? payments.filter((p) => p.invoice_id === inv.id && isBankMatched(p)).sort((a, b) => b.paid_at.localeCompare(a.paid_at))[0]
      : undefined;
  const left = inv?.due_date ? daysToDue(inv.due_date) : null;
  const openRepairs = repairs.filter((m) => OPEN_REPAIR.has(m.status));

  const shortcuts = [
    { href: "/portal/invoices", label: "Hóa đơn", icon: ReceiptText, tone: "blue" as const },
    { href: "/portal/maintenance", label: "Báo sửa chữa", icon: Wrench, tone: "red" as const, count: home.openMaintenance },
    { href: "/portal/contract", label: "Hợp đồng", icon: FileSignature, tone: "navy" as const },
    { href: "/portal/utilities", label: "Điện nước", icon: Gauge, tone: "amber" as const },
    { href: "/portal/notifications", label: "Thông báo", icon: Bell, tone: "navy" as const, count: home.unreadNotifications },
    { href: "/portal/payments", label: "Lịch sử trả tiền", icon: Wallet, tone: "green" as const },
  ];

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-[28px] font-semibold sm:text-[32px]">Chào {home.tenant.full_name.trim().split(/\s+/).at(-1)}</h1>
        {home.room ? (
          <p className="mt-0.5 text-base text-muted-foreground-subtle">
            Phòng {home.room.code} · {home.room.propertyName}
          </p>
        ) : null}
      </header>

      {/* This month's bill — the one thing a tenant opens the app for */}
      <Card className={cn("overflow-hidden", inv && due === 0 && "border-success/35")}>
        <CardHeader>
          <CardTitle className="text-lg">
            <IconTile icon={ReceiptText} tone={inv && due === 0 ? "green" : "blue"} size="sm" />
            {inv ? `Hóa đơn ${formatPeriod(inv.period).toLocaleLowerCase("vi-VN")}` : "Hóa đơn tháng này"}
          </CardTitle>
          {inv ? <AnimatedStatusBadge status={inv.status} map={INVOICE_STATUS} /> : null}
        </CardHeader>
        <div className="px-5 pb-6 pt-2">
          {!inv ? (
            <p className="py-4 text-[17px] text-muted-foreground-subtle">Chưa có hóa đơn</p>
          ) : due > 0 ? (
            <>
              <p className="text-[38px] font-semibold leading-tight tabular-nums text-foreground sm:text-[44px]">
                <AnimatedNumber value={due} />
              </p>
              {inv.due_date ? (
                <p className={cn("mt-1 text-[17px]", left !== null && left < 0 ? "font-semibold text-danger-strong" : "text-muted-foreground-subtle")}>
                  Hạn đóng {formatDate(inv.due_date)}
                  {left === null ? "" : left < 0 ? ` · quá hạn ${-left} ngày` : left === 0 ? " · hôm nay" : ` · còn ${left} ngày`}
                </p>
              ) : null}
              <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                <Link href={`/portal/invoices/${inv.id}`} className={cn(buttonVariants({ size: "xl" }), "w-full sm:w-auto")}>
                  <QrCode className="size-5!" aria-hidden /> Thanh toán bằng QR
                </Link>
                <Link href={`/portal/invoices/${inv.id}`} className="inline-flex min-h-11 items-center justify-center text-[15px] font-semibold text-secondary hover:underline">
                  Xem chi tiết hóa đơn
                </Link>
              </div>
            </>
          ) : (
            <>
              <p className="flex items-center gap-2 text-[30px] font-semibold leading-tight text-success-strong sm:text-[36px]">
                {/* quiet success: the window turns green and a check draws in, once */}
                <LogoMark variant="success" className="size-9" /> Đã đóng đủ
              </p>
              <p className="mt-1 text-[17px] tabular-nums text-muted-foreground-subtle">{formatVND(inv.total_amount)}</p>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                {matched ? (
                  <VerifiedBadge label={`Đã khớp ngân hàng lúc ${formatDateTime(matched.paid_at)}`}>
                    Đã khớp ngân hàng · {sealTime(formatDateTime(matched.paid_at))}
                  </VerifiedBadge>
                ) : null}
                <Link href={`/portal/invoices/${inv.id}`} className={buttonVariants({ variant: "secondary" })}>
                  Xem hóa đơn
                </Link>
              </div>
            </>
          )}
        </div>
      </Card>

      <nav aria-label="Lối tắt">
        <Stagger as="ul" className="grid grid-cols-3 gap-2.5 sm:gap-3 lg:grid-cols-6">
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
              icon={Wrench}
              title="Không có việc đang sửa"
              className="py-8"
              action={<Link href="/portal/maintenance" className={buttonVariants({ variant: "soft" })}>Báo sửa chữa</Link>}
            />
          ) : (
            <Stagger as="ul" className="divide-y divide-border px-5 pb-3">
              {openRepairs.slice(0, 4).map((m) => (
                <li key={m.id} className="flex items-center gap-3 py-3.5">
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
              <IconTile icon={Gauge} tone="amber" size="sm" /> Điện nước gần nhất
            </CardTitle>
            <SeeAll href="/portal/utilities" />
          </CardHeader>
          <dl className="grid grid-cols-2 gap-3 px-5 pb-5 pt-3">
            {(["electricity", "water"] as const).map((t) => {
              const r = home.latestReadings[t];
              const Icon = t === "electricity" ? Zap : Droplets;
              return (
                <div key={t} className="flex items-center gap-3 rounded-xl bg-surface-muted px-4 py-3.5">
                  <IconTile icon={Icon} tone={t === "electricity" ? "amber" : "blue"} size="sm" className="bg-surface" />
                  <div className="min-w-0">
                    <dt className="text-[15px] text-muted-foreground-subtle">{UTILITY_LABEL[t].label}</dt>
                    <dd className="whitespace-nowrap text-[17px] tabular-nums">
                      {r ? (
                        <>
                          <span className="text-[22px] font-semibold">{(r.current_value - r.previous_value).toLocaleString("vi-VN")}</span> {UTILITY_LABEL[t].unit}
                        </>
                      ) : (
                        "Chưa có"
                      )}
                    </dd>
                  </div>
                </div>
              );
            })}
          </dl>
        </Card>
      </div>
    </div>
  );
}
