import Link from "next/link";
import { ChevronRight, Gauge, ReceiptText, UserPlus, Wallet, Wrench } from "lucide-react";
import { formatDateTime, formatPeriod, formatVND, MAINTENANCE_STATUS, periodOf } from "@smarthost/shared";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { IconTile, type TileTone } from "@/components/ui/icon-tile";
import { MatchedMarker } from "@/components/ui/seal";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { ProgressFill } from "@/components/motion/progress-fill";
import { Stagger } from "@/components/motion/stagger";
import { ContactButtons } from "@/components/owner/contact-buttons";
import { OccupancyRing } from "@/components/owner/occupancy-ring";
import { RoomMap, RoomMapLegend } from "@/components/owner/room-map";
import { ownerContext } from "@/lib/page";
import { isBankMatched } from "@/lib/payments";
import { cn } from "@/lib/utils";

export const metadata = { title: "Tổng quan" };

const OPEN_INVOICE = new Set(["issued", "partially_paid", "overdue"]);
const OPEN_REPAIR = new Set(["open", "assigned", "in_progress"]);
const RANK: Record<string, number> = { overdue: 0, partially_paid: 1, issued: 2 };
const DAY = 86_400_000;
/** Overdue this long → the "Quá hạn" line pulses once when it first appears (attention, not alarm). */
const VERY_LATE_DAYS = 7;

function daysLate(due: string | null) {
  if (!due) return 0;
  return Math.floor((Date.now() - new Date(`${due}T23:59:59+07:00`).getTime()) / DAY) + 1;
}

export default async function OwnerHomePage() {
  const { user, ds, ownerId } = await ownerContext("dashboard.view");
  const period = periodOf();
  const [o, readings, invoices, payments, rooms, contracts, repairs] = await Promise.all([
    ds.getOwnerOverview(ownerId),
    ds.listUtilityReadings(ownerId, { period, utilityType: "electricity" }),
    ds.listInvoices(ownerId),
    ds.listPayments(ownerId),
    ds.listRooms(ownerId),
    ds.listContracts(ownerId, { status: "active" }),
    ds.listMaintenanceRequests(ownerId),
  ]);

  const firstName = user.fullName.trim().split(/\s+/).at(-1);
  const phoneByRoom = new Map(contracts.map((c) => [c.room_id, c.primaryTenantPhone]));
  const toRead = Math.max(o.occupiedRooms - new Set(readings.map((r) => r.room_id)).size, 0);
  const unpaid = invoices
    .filter((i) => OPEN_INVOICE.has(i.status))
    .sort((a, b) => (RANK[a.status] ?? 9) - (RANK[b.status] ?? 9) || (a.due_date ?? "").localeCompare(b.due_date ?? ""));
  const openRepairs = repairs.filter((m) => OPEN_REPAIR.has(m.status));
  const recent = payments.filter((p) => p.status === "confirmed").slice(0, 4);
  const collected = o.monthRevenue.value;
  const expected = collected + o.outstandingAmount;
  const pct = expected > 0 ? Math.round((collected / expected) * 100) : 100;
  const occupiedRooms = rooms.filter((r) => r.status === "occupied").length;

  const actions: Array<{ href: string; label: string; note: string; icon: typeof Gauge; tone: TileTone; alert?: boolean }> = [
    { href: "/dashboard/utilities", label: "Ghi điện nước", note: toRead ? `Còn ${toRead} phòng` : "Đã ghi đủ", icon: Gauge, tone: "amber", alert: toRead > 0 },
    { href: "/dashboard/invoices", label: "Hóa đơn", note: formatPeriod(period), icon: ReceiptText, tone: "blue" },
    { href: "/dashboard/payments", label: "Thu tiền", note: unpaid.length ? `${unpaid.length} chưa đóng` : "Đã thu đủ", icon: Wallet, tone: "green", alert: unpaid.length > 0 },
    { href: "/dashboard/contracts", label: "Thêm khách", note: `${o.vacantRooms} phòng trống`, icon: UserPlus, tone: "navy" },
    { href: "/dashboard/maintenance", label: "Sửa chữa", note: openRepairs.length ? `${openRepairs.length} việc mở` : "Không có việc", icon: Wrench, tone: "red", alert: openRepairs.length > 0 },
  ];

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">Chào {firstName}</h1>
          <p className="mt-0.5 text-[15px] text-muted-foreground-subtle">
            {formatPeriod(period)} · {o.occupiedRooms}/{o.totalRooms} phòng đang thuê
          </p>
        </div>
        {rooms.length ? <OccupancyRing occupied={occupiedRooms} total={rooms.length} /> : null}
      </header>

      {/* Quick actions: big icon + word, one tap to each monthly job */}
      <nav aria-label="Việc nhanh">
        <ul className="grid grid-cols-3 gap-2.5 sm:grid-cols-5 sm:gap-3">
          {actions.map((a) => (
            <li key={a.href}>
              <Link
                href={a.href}
                className="motion-press motion-lift flex h-full flex-col items-center gap-2 rounded-2xl border border-border bg-surface px-1.5 py-4 text-center shadow-card"
              >
                <IconTile icon={a.icon} tone={a.tone} size="lg" />
                <span className="text-[15px] font-semibold leading-tight">{a.label}</span>
                <span className={cn("text-[13px] leading-tight", a.alert ? "font-medium text-danger-strong" : "text-muted-foreground")}>{a.note}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="grid gap-5 lg:grid-cols-3">
        {/* Who has not paid — first on phones */}
        <Card className="lg:order-2 lg:col-span-2">
          <CardHeader>
            <CardTitle>
              Chưa đóng tiền
              {unpaid.length ? <span className="rounded-full bg-danger-soft px-2 py-0.5 text-[13px] font-semibold text-danger-strong">{unpaid.length}</span> : null}
            </CardTitle>
            <Link href="/dashboard/invoices?status=overdue" className="inline-flex items-center text-sm font-semibold text-secondary hover:underline">
              Xem hết <ChevronRight className="size-4" aria-hidden />
            </Link>
          </CardHeader>
          {unpaid.length === 0 ? (
            <EmptyState icon={Wallet} title="Đã thu đủ tháng này" />
          ) : (
            <Stagger as="ul" className="divide-y divide-border px-2 pb-2">
              {unpaid.slice(0, 5).map((i) => {
                const late = daysLate(i.due_date);
                return (
                  <li key={i.id} className="group/row flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:gap-4">
                    <Link href={`/dashboard/invoices/${i.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                      <span className="inline-flex h-11 min-w-14 shrink-0 items-center justify-center rounded-xl bg-primary-soft px-2 text-[15px] font-bold text-primary">{i.roomCode}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{i.tenantName}</span>
                        <span className={cn("block whitespace-nowrap text-[13px]", late > 0 ? "font-medium text-danger-strong" : "text-muted-foreground")}>
                          {late >= VERY_LATE_DAYS ? (
                            <span className="inline-block origin-left animate-pulse-once [animation-delay:var(--dur-slow)]">Quá hạn {late} ngày</span>
                          ) : late > 0 ? (
                            `Quá hạn ${late} ngày`
                          ) : (
                            "Chưa đến hạn"
                          )}
                        </span>
                      </span>
                      <span className="shrink-0 text-[17px] font-semibold tabular-nums">{formatVND(i.outstandingAmount)}</span>
                    </Link>
                    {/* Mouse users: call/Zalo appear on row hover or keyboard focus. Touch (coarse pointer): always shown. */}
                    <ContactButtons
                      phone={phoneByRoom.get(i.room_id)}
                      name={i.tenantName}
                      className="justify-end transition-opacity duration-(--dur-fast) ease-(--ease-standard) pointer-fine:opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100"
                    />
                  </li>
                );
              })}
            </Stagger>
          )}
        </Card>

        {/* This month's money */}
        <Card className="lg:order-1 lg:self-start">
          <CardHeader>
            <CardTitle>
              <IconTile icon={Wallet} tone="green" size="sm" /> Tiền tháng này
            </CardTitle>
          </CardHeader>
          <div className="px-5 pb-5 pt-2">
            <p className="text-sm text-muted-foreground-subtle">Đã thu</p>
            <p className="text-[28px] font-semibold tabular-nums text-success-strong">
              <AnimatedNumber value={collected} />
            </p>
            <ProgressFill percent={pct} label="Tỷ lệ đã thu" tone="success" className="mt-3 h-2.5" />
            <div className="mt-3 flex items-baseline justify-between gap-3 text-[15px]">
              <span className="text-muted-foreground-subtle">Còn phải thu</span>
              <span className="font-semibold tabular-nums text-danger-strong">
                <AnimatedNumber value={o.outstandingAmount} />
              </span>
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-3 text-[15px]">
              <span className="text-muted-foreground-subtle">Hóa đơn quá hạn</span>
              <span className={cn("font-semibold tabular-nums", o.overdueInvoices ? "text-danger-strong" : "text-foreground")}>
                <AnimatedNumber value={o.overdueInvoices} format="number" />
              </span>
            </div>
          </div>
        </Card>
      </div>

      {/* Room map */}
      <Card>
        <CardHeader>
          <CardTitle>Sơ đồ phòng</CardTitle>
          <RoomMapLegend />
        </CardHeader>
        <div className="px-5 pb-5 pt-3">
          {rooms.length ? (
            <RoomMap rooms={rooms} limit={60} />
          ) : (
            <EmptyState title="Chưa có phòng" action={<Link href="/dashboard/rooms" className="font-semibold text-secondary">Thêm phòng</Link>} />
          )}
          {rooms.length > 60 ? (
            <Link href="/dashboard/rooms" className="mt-4 inline-flex items-center text-sm font-semibold text-secondary hover:underline">
              Xem tất cả {rooms.length} phòng <ChevronRight className="size-4" aria-hidden />
            </Link>
          ) : null}
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>
              <IconTile icon={Wrench} tone="red" size="sm" /> Sửa chữa đang mở
            </CardTitle>
            <Link href="/dashboard/maintenance" className="inline-flex items-center text-sm font-semibold text-secondary hover:underline">
              Xem hết <ChevronRight className="size-4" aria-hidden />
            </Link>
          </CardHeader>
          {openRepairs.length === 0 ? (
            <EmptyState icon={Wrench} title="Không có việc sửa chữa" />
          ) : (
            <Stagger as="ul" className="divide-y divide-border px-5 pb-3">
              {openRepairs.slice(0, 4).map((m) => (
                <li key={m.id} className="flex items-center gap-3 py-3">
                  <span className="inline-flex h-10 min-w-12 items-center justify-center rounded-lg bg-surface-muted px-2 text-sm font-bold">{m.roomCode}</span>
                  <span className="min-w-0 flex-1 truncate font-medium">{m.title}</span>
                  <StatusBadge status={m.status} map={MAINTENANCE_STATUS} />
                </li>
              ))}
            </Stagger>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              <IconTile icon={ReceiptText} tone="green" size="sm" /> Vừa thu
            </CardTitle>
            <Link href="/dashboard/payments" className="inline-flex items-center text-sm font-semibold text-secondary hover:underline">
              Xem hết <ChevronRight className="size-4" aria-hidden />
            </Link>
          </CardHeader>
          {recent.length === 0 ? (
            <EmptyState icon={ReceiptText} title="Chưa có khoản thu" />
          ) : (
            <Stagger as="ul" className="divide-y divide-border px-5 pb-3">
              {recent.map((p) => (
                <li key={p.id} className="flex items-center gap-3 py-3">
                  <span className="inline-flex h-10 min-w-12 items-center justify-center rounded-lg bg-success-soft px-2 text-sm font-bold text-success-strong">{p.roomCode}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{p.tenantName}</span>
                    {isBankMatched(p) ? <MatchedMarker /> : <span className="text-[13px] text-muted-foreground">Tiền mặt · {formatDateTime(p.paid_at)}</span>}
                  </span>
                  <span className="whitespace-nowrap font-semibold tabular-nums text-success-strong">+{formatVND(p.amount)}</span>
                </li>
              ))}
            </Stagger>
          )}
        </Card>
      </div>
    </div>
  );
}
