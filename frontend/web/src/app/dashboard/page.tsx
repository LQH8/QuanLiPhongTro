import Link from "next/link";
import {
  ArrowRight, CalendarClock, MapPinCheck, ChevronRight, ClipboardCheck, DoorOpen, Gauge, Inbox, Link2, ReceiptText, TrendingDown, TrendingUp, TriangleAlert, UserPlus, Wallet, Wrench,
} from "lucide-react";
import {
  addMonthsToPeriod,
  BASELINE_MONTHS,
  can,
  type Capability,
  displayContractStatus,
  displayInvoiceStatus,
  formatDate,
  formatDateTime,
  formatPeriod,
  formatVND,
  MAINTENANCE_STATUS,
  periodAnomalies,
  periodOf,
  type ReminderBankInfo,
} from "@smarthost/shared";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { HeroCard, HeroChip } from "@/components/ui/hero-card";
import { IconTile, type TileTone } from "@/components/ui/icon-tile";
import { MatchedMarker } from "@/components/ui/seal";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { RevenueTrend } from "@/components/charts/charts";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { ProgressFill } from "@/components/motion/progress-fill";
import { Stagger } from "@/components/motion/stagger";
import { QuickCashPaymentButton } from "@/components/forms/billing-forms";
import { MorningBriefCard } from "@/components/owner/morning-brief-card";
import { RemindButton } from "@/components/owner/remind-button";
import { RoomChip } from "@/components/owner/room-chip";
import { RoomMap, RoomMapLegend } from "@/components/owner/room-map";
import { RoomSummary } from "@/components/owner/room-summary";
import { InvitationList } from "@/components/shared/invitation-list";
import { getMyInvitations } from "@/lib/invitations";
import { ownerContext } from "@/lib/page";
import { residenceDue } from "@/lib/residence";
import { isBankMatched } from "@/lib/payments";
import { cn, formatPercent, greeting } from "@/lib/utils";

export const metadata = { title: "Tổng quan" };

const OPEN_INVOICE = new Set(["issued", "partially_paid", "overdue"]);
const OPEN_REPAIR = new Set(["open", "assigned", "in_progress"]);
const RANK: Record<string, number> = { overdue: 0, partially_paid: 1, issued: 2 };
/** Overdue this long → the "Quá hạn" line pulses once when it first appears (attention, not alarm). */
const VERY_LATE_DAYS = 7;

const SEE_ALL = "inline-flex min-h-11 items-center gap-0.5 rounded-lg px-2 text-sm font-semibold text-secondary hover:bg-secondary-soft";

export default async function OwnerHomePage() {
  const { user, ds, ownerId } = await ownerContext("dashboard.view");
  const period = periodOf();
  const [o, periodReadings, invoices, payments, rooms, contracts, repairs, bankAccounts, readingHistory, tenants, transfers, contractRequests] = await Promise.all([
    ds.getOwnerOverview(ownerId),
    ds.listUtilityReadings(ownerId, { period }),
    ds.listInvoices(ownerId),
    ds.listPayments(ownerId),
    ds.listRooms(ownerId),
    ds.listContracts(ownerId, { status: "active" }),
    ds.listMaintenanceRequests(ownerId),
    // Bank line in the "Nhắc" message only; a role that cannot read bank accounts simply gets a reminder without it.
    ds.listBankAccounts(ownerId).catch(() => []),
    // usage history → "đồng hồ dùng bất thường" (same rule as the Điện nước page)
    ds.listReadingsBetween(ownerId, addMonthsToPeriod(period, -BASELINE_MONTHS), addMonthsToPeriod(period, -1)),
    ds.listTenants(ownerId),
    can(user.roles, "payment.record") ? ds.listPaymentMatchQueue(ownerId).catch(() => []) : Promise.resolve([]),
    can(user.roles, "contract.manage") ? ds.listContractRequests(ownerId, { status: "pending" }).catch(() => []) : Promise.resolve([]),
  ]);
  // an invited employee who signed up as a landlord by mistake finds the invitation here
  const jobs = o.totalRooms === 0 && user.roles.includes("OWNER") ? (await getMyInvitations()).filter((i) => i.kind === "employee") : [];
  const account = bankAccounts.find((a) => a.is_default) ?? bankAccounts[0];
  const bank: ReminderBankInfo | null = account
    ? { bankName: account.bank_name, bankCode: account.bank_code, accountNumber: account.account_number, accountName: account.account_name }
    : null;
  const canCollect = can(user.roles, "payment.record");
  // STAFF has no access to payments: a total built from them would read "Đã thu 0đ", so money blocks are left out
  const seesMoney = can(user.roles, "payment.view");

  const firstName = user.fullName.trim().split(/\s+/).at(-1);
  const phoneByRoom = new Map(contracts.map((c) => [c.room_id, c.primaryTenantPhone]));
  const readings = periodReadings.filter((r) => r.utility_type === "electricity");
  const toRead = Math.max(o.occupiedRooms - new Set(readings.map((r) => r.room_id)).size, 0);
  const toApprove = periodReadings.filter((r) => !r.confirmed_at).length;
  const occupiedIds = new Set(rooms.filter((r) => r.status === "occupied").map((r) => r.id));
  const odd = periodAnomalies({ readings: periodReadings, history: readingHistory, period, occupiedRoomIds: occupiedIds }).size;
  // Displayed status (overdue as soon as the due date has passed, before the nightly job) — display only, never written back.
  const now = new Date();
  const unpaid = invoices
    .filter((i) => OPEN_INVOICE.has(i.status))
    .map((i) => ({ ...i, shown: displayInvoiceStatus(i, now) }))
    .sort((a, b) => (RANK[a.shown.status] ?? 9) - (RANK[b.shown.status] ?? 9) || (a.due_date ?? "").localeCompare(b.due_date ?? ""));
  const overdueCount = unpaid.filter((i) => i.shown.status === "overdue").length;
  const openRepairs = repairs.filter((m) => OPEN_REPAIR.has(m.status));
  const newRepairs = repairs.filter((m) => m.status === "open").length;
  // still "active" in the database but past the end date: the renter may still live there and no invoice is generated
  const lapsed = contracts.filter((c) => displayContractStatus(c) === "expired").length;
  const residence = can(user.roles, "tenant.manage") ? residenceDue(tenants, contracts) : { unregistered: [], expiring: [] };
  const recent = payments.filter((p) => p.status === "confirmed").slice(0, 4);
  const collected = o.monthRevenue.value;
  const expected = collected + o.outstandingAmount;
  // nothing billed yet: no percentage to show ("100%" would claim everything was collected)
  const pct = expected > 0 ? Math.round((collected / expected) * 100) : null;
  const occupancy = Math.round(o.occupancyRate * 100);
  const change = o.monthRevenue.change;
  const trend = o.revenueSeries.slice(-6);

  // "Việc hôm nay": each row is one job with its own colour + icon + words (never colour alone).
  const allTasks: Array<{ href: string; label: string; count: number; icon: typeof Gauge; tone: TileTone; done: string; cap?: Capability }> = [
    // someone is waiting for an answer: listed only while there is something to do
    ...(transfers.length ? [{ href: "/dashboard/payments", label: "khoản tiền vào chờ ghép hóa đơn", count: transfers.length, icon: Link2, tone: "coral" as const, done: "" }] : []),
    ...(contractRequests.length ? [{ href: "/dashboard/contracts", label: "yêu cầu gia hạn hoặc trả phòng", count: contractRequests.length, icon: Inbox, tone: "navy" as const, done: "" }] : []),
    ...(toApprove ? [{ href: "/dashboard/utilities", label: "chỉ số điện nước chờ duyệt", count: toApprove, icon: ClipboardCheck, tone: "amber" as const, done: "", cap: "invoice.manage" as const }] : []),
    { href: "/dashboard/utilities", label: "phòng chưa ghi điện nước", count: toRead, icon: Gauge, tone: "coral", done: toApprove ? "Đã ghi đủ, còn chờ duyệt" : "Đã ghi đủ điện nước" },
    { href: "/dashboard/utilities?anomaly=1", label: "đồng hồ dùng bất thường", count: odd, icon: TriangleAlert, tone: "amber", done: "Chưa thấy đồng hồ bất thường" },
    { href: "/dashboard/invoices?status=overdue", label: "hóa đơn quá hạn", count: overdueCount, icon: ReceiptText, tone: "red", done: "Không có hóa đơn quá hạn" },
    ...(lapsed ? [{ href: "/dashboard/contracts?status=expired", label: "hợp đồng đã hết hạn, cần gia hạn hoặc trả phòng", count: lapsed, icon: CalendarClock, tone: "red" as const, done: "", cap: "contract.manage" as const }] : []),
    { href: "/dashboard/contracts?status=expiring", label: "hợp đồng sắp hết hạn", count: o.expiringContracts, icon: CalendarClock, tone: "amber", done: "Không hợp đồng nào sắp hết", cap: "contract.manage" },
    { href: "/dashboard/tenants?status=residence", label: "người cần khai báo tạm trú", count: residence.unregistered.length + residence.expiring.length, icon: MapPinCheck, tone: "navy", done: "Đã khai báo tạm trú đủ", cap: "tenant.manage" },
    { href: "/dashboard/maintenance", label: "yêu cầu sửa chữa mới", count: newRepairs, icon: Wrench, tone: "sky", done: "Không có yêu cầu mới" },
    { href: "/dashboard/rooms?status=vacant", label: "phòng đang trống", count: o.vacantRooms, icon: DoorOpen, tone: "teal", done: o.totalRooms ? "Kín phòng" : "Chưa thêm phòng nào" },
  ];
  const tasks = allTasks.filter((t) => !t.cap || can(user.roles, t.cap));
  const pending = tasks.filter((t) => t.count > 0).length;

  const allActions: Array<{ href: string; label: string; icon: typeof Gauge; tone: TileTone; cap: Capability }> = [
    { href: "/dashboard/utilities", label: "Ghi điện nước", icon: Gauge, tone: "coral", cap: "utility.record" },
    { href: "/dashboard/invoices", label: "Lập hóa đơn", icon: ReceiptText, tone: "teal", cap: "invoice.manage" },
    { href: "/dashboard/payments", label: "Thu tiền", icon: Wallet, tone: "green", cap: "payment.record" },
    { href: "/dashboard/tenants", label: "Thêm khách", icon: UserPlus, tone: "sky", cap: "tenant.manage" },
    { href: "/dashboard/maintenance", label: "Sửa chữa", icon: Wrench, tone: "amber", cap: "maintenance.view" },
  ];
  const actions = allActions.filter((a) => can(user.roles, a.cap));

  return (
    <div className="space-y-5">
      <header className="flex animate-fade-up flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h1 className="font-display text-[28px] font-extrabold tracking-tight text-primary sm:text-[34px]">
            <span className="block font-sans text-[15px] font-semibold tracking-normal text-secondary">{greeting()},</span> {firstName}
          </h1>
          <p className="mt-0.5 text-[15px] text-muted-foreground-subtle">
            {formatPeriod(period)} · {o.occupiedRooms}/{o.totalRooms} phòng đang thuê
          </p>
        </div>
        <nav aria-label="Việc nhanh" className="-mx-1 flex max-w-full gap-2 overflow-x-auto px-1 pb-1">
          {actions.map((a) => (
            <Link
              key={a.href}
              href={a.href}
              className={cn(buttonVariants({ variant: "secondary" }), "group h-auto min-h-12 justify-start gap-2.5 py-1.5 pl-1.5 pr-4")}
            >
              <IconTile icon={a.icon} tone={a.tone} size="sm" className="transition-transform group-hover:scale-110" />
              {a.label}
            </Link>
          ))}
        </nav>
      </header>

      {o.totalRooms === 0 && !can(user.roles, "settings.manage") ? (
        <Card className="p-5">
          <EmptyState compact icon={DoorOpen} title="Chưa có phòng nào để làm việc" description="Nhờ chủ nhà phân công khu trọ cho bạn ở mục Nhân viên, hoặc thêm phòng trước." />
        </Card>
      ) : o.totalRooms === 0 ? (
        <>
        {jobs.length ? (
          <section aria-labelledby="jobs-title" className="grid gap-2.5">
            <h2 id="jobs-title" className="text-[17px] font-bold">Bạn được mời làm việc cho một chủ nhà</h2>
            <InvitationList items={jobs} ownerAccount />
          </section>
        ) : null}
        <Card className="surface-tint flex flex-col gap-4 p-5 sm:flex-row sm:items-center" accent="brand">
          <IconTile icon={DoorOpen} tone="teal" size="lg" />
          <div className="min-w-0 flex-1">
            <p className="font-display text-[19px] font-bold text-primary">Bắt đầu trong 4 bước</p>
            <p className="text-[15px] text-muted-foreground-subtle">Thêm khu trọ, tòa nhà và phòng, kiểm tra dịch vụ và tài khoản nhận tiền.</p>
          </div>
          <Button asChild size="lg">
            <Link href="/onboarding/setup">
              Thiết lập ngay <ArrowRight aria-hidden />
            </Link>
          </Button>
        </Card>
        </>
      ) : can(user.roles, "ai.use") ? (
        <MorningBriefCard />
      ) : null}

      <div className="grid gap-5 lg:grid-cols-5">
        {/* Money moment: this month's collections */}
        {seesMoney ? (
        <HeroCard className="animate-fade-up lg:col-span-3" aria-labelledby="hero-title">
          <div className="relative flex flex-wrap items-center justify-between gap-3">
            <p id="hero-title" className="text-[15px] font-semibold text-hero-muted">
              Đã thu {formatPeriod(period).toLowerCase()}
            </p>
            {typeof change === "number" ? (
              <HeroChip>
                {change >= 0 ? <TrendingUp className="size-4" aria-hidden /> : <TrendingDown className="size-4" aria-hidden />}
                {change >= 0 ? "+" : "−"}
                {formatPercent(Math.abs(change), 1)} so với tháng trước
              </HeroChip>
            ) : null}
          </div>
          <p className="relative mt-2 font-display text-[40px] font-extrabold leading-none tracking-tight text-hero-foreground tabular-nums sm:text-[52px]">
            <AnimatedNumber value={collected} />
          </p>
          <div className="relative mt-5">
            <div className="mb-2 flex justify-between text-[13px] font-semibold text-hero-muted">
              <span>Tiến độ thu {formatPeriod(period).toLowerCase()}</span>
              <span className="tabular-nums text-hero-foreground">{pct === null ? "Chưa có khoản phải thu" : `${pct}%`}</span>
            </div>
            <ProgressFill percent={pct ?? 0} label={`Tiến độ thu ${formatPeriod(period).toLowerCase()}`} className="h-3 bg-hero-foreground/15" barClassName="bg-brand-bright" />
          </div>
          <dl className="relative mt-5 grid grid-cols-2 gap-x-4 gap-y-3 rounded-2xl bg-hero-foreground/10 p-3 ring-1 ring-inset ring-hero-foreground/15 sm:grid-cols-3 sm:gap-4 sm:p-4">
            <div className="col-span-2 border-b border-hero-foreground/15 pb-3 sm:col-span-1 sm:border-0 sm:pb-0">
              <dt className="text-[13px] text-hero-muted">Còn phải thu</dt>
              <dd className="mt-0.5 text-[19px] font-bold tabular-nums text-hero-foreground sm:text-[17px]">
                <AnimatedNumber value={o.outstandingAmount} />
              </dd>
            </div>
            <div>
              <dt className="text-[13px] text-hero-muted">Quá hạn</dt>
              <dd className="mt-0.5 text-[15px] font-bold tabular-nums text-hero-foreground sm:text-[17px]">{overdueCount} hóa đơn</dd>
            </div>
            <div>
              <dt className="text-[13px] text-hero-muted">Lấp đầy</dt>
              <dd className="mt-0.5 text-[15px] font-bold tabular-nums text-hero-foreground sm:text-[17px]">{occupancy}%</dd>
            </div>
          </dl>
          {/* phones: both full width, one under the other (no orphaned ghost link); ≥640px: one row */}
          <div className="relative mt-5 grid gap-2 sm:flex sm:flex-wrap">
            <Button asChild variant="hero" size="lg">
              <Link href="/dashboard/payments">
                <Wallet aria-hidden /> Thu tiền
              </Link>
            </Button>
            <Button asChild variant="ghost" size="lg" className="text-hero-foreground hover:bg-hero-foreground/10 active:bg-hero-foreground/15">
              <Link href="/dashboard/reports">
                Xem báo cáo <ArrowRight aria-hidden />
              </Link>
            </Button>
          </div>
        </HeroCard>
        ) : null}

        {/* Today's jobs */}
        <Card className={cn("animate-fade-up [animation-delay:60ms]", seesMoney ? "lg:col-span-2" : "lg:col-span-5")}>
          <CardHeader>
            <CardTitle>Việc hôm nay</CardTitle>
            <span className={cn("rounded-full px-2.5 py-1 text-[13px] font-bold", pending ? "bg-coral-soft text-coral-strong" : "bg-success-soft text-success-strong")}>
              {pending ? `${pending} việc cần làm` : "Đã xong hết"}
            </span>
          </CardHeader>
          <Stagger as="ul" className="space-y-1 px-3 pb-3">
            {tasks.map((t) => (
              <li key={t.label}>
                <Link href={t.href} className="group flex min-h-14 items-center gap-3 rounded-2xl px-2 py-2 transition-colors hover:bg-surface-muted">
                  <IconTile icon={t.icon} tone={t.count ? t.tone : "gray"} size="sm" />
                  <span className={cn("min-w-0 flex-1 text-[15px]", t.count ? "font-semibold text-foreground" : "font-medium text-muted-foreground-subtle")}>
                    {t.count ? (
                      <>
                        <span className="tabular-nums">{t.count}</span> {t.label}
                      </>
                    ) : (
                      t.done
                    )}
                  </span>
                  <ChevronRight className="size-5 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
                </Link>
              </li>
            ))}
          </Stagger>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-5">
        {/* Who has not paid */}
        <Card className={seesMoney ? "lg:col-span-3" : "lg:col-span-5"} accent="danger">
          <CardHeader>
            <CardTitle>
              Chưa đóng tiền
              {unpaid.length ? <span className="rounded-full bg-danger-soft px-2 py-0.5 text-[13px] font-bold text-danger-strong">{unpaid.length}</span> : null}
            </CardTitle>
            <Link href="/dashboard/invoices?status=overdue" className={SEE_ALL}>
              Xem hết <ChevronRight className="size-4" aria-hidden />
            </Link>
          </CardHeader>
          {unpaid.length === 0 ? (
            <EmptyState compact icon={Wallet} title="Đã thu đủ tháng này" description="Mọi hóa đơn đều đã được thanh toán." />
          ) : (
            <Stagger as="ul" className="divide-y divide-border px-2 pb-2">
              {unpaid.slice(0, 5).map((i) => {
                const late = i.shown.overdueDays;
                return (
                  // Phones: room + name + amount, then the two buttons. ≥640px: one aligned row — name | amount | Nhắc · Thu tiền.
                  <li key={i.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-3 py-3 sm:grid-cols-[minmax(0,1fr)_7.5rem_auto]">
                    <Link href={`/dashboard/invoices/${i.id}`} className="flex min-w-0 items-center gap-3 rounded-xl">
                      <RoomChip code={i.roomCode} tone={late > 0 ? "red" : "amber"} />
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold leading-snug [overflow-wrap:anywhere]">{i.tenantName}</span>
                        <span className={cn("block whitespace-nowrap text-[13px]", late > 0 ? "font-semibold text-danger-strong" : "text-warning-strong")}>
                          {late >= VERY_LATE_DAYS ? (
                            <span className="inline-block origin-left animate-pulse-once [animation-delay:var(--dur-slow)]">Quá hạn {late} ngày</span>
                          ) : late > 0 ? (
                            `Quá hạn ${late} ngày`
                          ) : i.due_date ? (
                            `Hạn ${formatDate(i.due_date)}`
                          ) : (
                            "Chưa đến hạn"
                          )}
                        </span>
                      </span>
                    </Link>
                    <span className="text-right text-[17px] font-bold tabular-nums">{formatVND(i.outstandingAmount)}</span>
                    <div className="col-span-2 grid grid-cols-2 gap-2 sm:col-span-1 sm:flex sm:justify-end">
                      <RemindButton
                        tenantName={i.tenantName}
                        roomCode={i.roomCode}
                        period={i.period}
                        invoiceNo={i.invoice_no}
                        amount={i.outstandingAmount}
                        dueDate={i.due_date}
                        paymentCode={i.payment_code}
                        daysLate={late}
                        bank={bank}
                        phone={phoneByRoom.get(i.room_id)}
                      />
                      {canCollect ? (
                        <QuickCashPaymentButton
                          invoiceId={i.id}
                          outstanding={i.outstandingAmount}
                          roomCode={i.roomCode}
                          tenantName={i.tenantName}
                          className="h-11 sm:h-9"
                        />
                      ) : (
                        <Button asChild variant="soft" size="sm" className="h-11 sm:h-9">
                          <Link href={`/dashboard/invoices/${i.id}`} aria-label={`Xem hóa đơn phòng ${i.roomCode}, ${i.tenantName}`}>
                            <ReceiptText aria-hidden /> Xem
                          </Link>
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </Stagger>
          )}
        </Card>

        {/* Six-month trend */}
        {seesMoney ? (
        <Card className="lg:col-span-2 lg:self-start">
          <CardHeader>
            <CardTitle>
              <IconTile icon={TrendingUp} tone="teal" size="sm" /> Tiền đã thu 6 tháng
            </CardTitle>
          </CardHeader>
          <div className="px-3 pb-4">
            {trend.length ? <RevenueTrend data={trend} /> : <EmptyState compact title="Chưa có số liệu" />}
          </div>
        </Card>
        ) : null}
      </div>

      {/* Room map — phones get a per-status count card instead (the full map is ~2.000px tall at 390px) */}
      {rooms.length ? (
        <Card className="md:hidden">
          <CardHeader>
            <CardTitle>Phòng</CardTitle>
            <span className="text-[13px] font-semibold text-muted-foreground-subtle">
              {o.occupiedRooms}/{o.totalRooms} đang thuê
            </span>
          </CardHeader>
          <RoomSummary rooms={rooms} className="px-4 pb-4" />
        </Card>
      ) : null}
      <Card className={rooms.length ? "hidden md:block" : undefined}>
        <CardHeader>
          <CardTitle>Sơ đồ phòng</CardTitle>
          <RoomMapLegend />
        </CardHeader>
        <div className="px-5 pb-5 pt-3">
          {rooms.length ? (
            <RoomMap rooms={rooms} limit={60} />
          ) : (
            <EmptyState
              title="Chưa có phòng"
              description={can(user.roles, "room.manage") ? "Thêm khu trọ, tòa nhà và phòng để thấy sơ đồ ở đây." : undefined}
              action={
                can(user.roles, "room.manage") ? (
                  <Button asChild>
                    <Link href="/dashboard/rooms">Thêm phòng</Link>
                  </Button>
                ) : undefined
              }
            />
          )}
          {rooms.length > 60 ? (
            <Link href="/dashboard/rooms" className={cn(SEE_ALL, "mt-4")}>
              Xem tất cả {rooms.length} phòng <ChevronRight className="size-4" aria-hidden />
            </Link>
          ) : null}
        </div>
      </Card>

      <div className={cn("grid gap-5", seesMoney && "lg:grid-cols-2")}>
        <Card>
          <CardHeader>
            <CardTitle>
              <IconTile icon={Wrench} tone="coral" size="sm" /> Sửa chữa đang mở
            </CardTitle>
            <Link href="/dashboard/maintenance" className={SEE_ALL}>
              Xem hết <ChevronRight className="size-4" aria-hidden />
            </Link>
          </CardHeader>
          {openRepairs.length === 0 ? (
            <EmptyState compact icon={Wrench} title="Không có việc sửa chữa" />
          ) : (
            <Stagger as="ul" className="divide-y divide-border px-5 pb-3">
              {openRepairs.slice(0, 4).map((m) => (
                <li key={m.id} className="flex items-center gap-3 py-3">
                  <RoomChip code={m.roomCode} tone="gray" className="h-10 min-w-12 text-sm" />
                  <span className="min-w-0 flex-1 truncate font-medium">{m.title}</span>
                  <StatusBadge status={m.status} map={MAINTENANCE_STATUS} />
                </li>
              ))}
            </Stagger>
          )}
        </Card>

        {seesMoney ? (
        <Card>
          <CardHeader>
            <CardTitle>
              <IconTile icon={ReceiptText} tone="green" size="sm" /> Vừa thu
            </CardTitle>
            <Link href="/dashboard/payments" className={SEE_ALL}>
              Xem hết <ChevronRight className="size-4" aria-hidden />
            </Link>
          </CardHeader>
          {recent.length === 0 ? (
            <EmptyState compact icon={ReceiptText} title="Chưa có khoản thu" />
          ) : (
            <Stagger as="ul" className="divide-y divide-border px-5 pb-3">
              {recent.map((p) => (
                <li key={p.id} className="flex items-center gap-3 py-3">
                  <RoomChip code={p.roomCode} tone="green" className="h-10 min-w-12 text-sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{p.tenantName}</span>
                    {isBankMatched(p) ? <MatchedMarker /> : <span className="text-[13px] text-muted-foreground-subtle">Tiền mặt · {formatDateTime(p.paid_at)}</span>}
                  </span>
                  <span className="whitespace-nowrap font-bold tabular-nums text-success-strong">+{formatVND(p.amount)}</span>
                </li>
              ))}
            </Stagger>
          )}
        </Card>
        ) : null}
      </div>
    </div>
  );
}
