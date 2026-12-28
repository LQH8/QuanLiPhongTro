/**
 * DemoDataSource — in-memory implementation of SmartHostDataSource over the SAMPLE dataset.
 * Enabled only by DATA_MODE=demo. Read-only: writes must return DEMO_READ_ONLY.
 */
import { expenseItems } from "../expense-items";
import type {
  OwnerActivityPage,
  ActivityItem,
  AppRole,
  AuditLogPage,
  EmployeeAccountListItem,
  BuildingWithStats,
  ContractListItem,
  ContractRequest,
  ContractRequestListItem,
  ContractRequestStatus,
  EmployeeListItem,
  ExpenseListItem,
  InvoiceDetail,
  InvoiceFilters,
  InvoiceListItem,
  MaintenanceListItem,
  Notification,
  OwnerAccountListItem,
  OwnerOverview,
  OwnerVerificationListItem,
  PaymentListItem,
  PlatformOverview,
  PlatformRevenue,
  PropertyWithStats,
  RevenuePoint,
  RoomDetail,
  RoomEquipmentItem,
  RoomFilters,
  RoomListItem,
  Service,
  SmartHostDataSource,
  SubscriptionPlan,
  Subscription,
  SubscriptionWithPlan,
  SystemMonitoring,
  TenantContract,
  TenantHome,
  TenantListItem,
  UtilityReading,
  UtilityReadingListItem,
  BankAccount,
  Invoice,
  ContractStatus,
  MaintenanceStatus,
  TenantStatus,
  UtilityType,
} from "@smarthost/types";
import {
  addDays,
  addMonthsToPeriod,
  calcConsumption,
  computePlatformRevenue,
  daysBetween,
  displayInvoiceStatus,
  estimateAiCostAmount,
  outstandingOf,
  todayVN,
} from "@smarthost/shared";
import type { PaymentMatchQueueItem, UtilityRate } from "@smarthost/types";
import { describeActivity } from "@smarthost/shared";
import { buildDemoDataset, DEMO_IDS, type DemoDataset } from "./dataset";

const OPEN_INVOICE = new Set(["issued", "partially_paid", "overdue"]);
const OPEN_MAINTENANCE = new Set(["open", "assigned", "in_progress"]);

function normalize(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();
}

export class DemoDataSource implements SmartHostDataSource {
  readonly mode = "demo" as const;
  private readonly d: DemoDataset;

  constructor(now: Date = new Date()) {
    this.d = buildDemoDataset(now);
  }

  // ── helpers ──────────────────────────────────────────────────────────────
  private today() {
    return todayVN(this.d.now);
  }
  /** tenant_id → email of a pending, unexpired invitation */
  private pendingInvites() {
    const now = this.d.now.getTime();
    return new Map(
      this.d.tenantInvitations
        .filter((i) => i.status === "pending" && new Date(i.expires_at).getTime() > now)
        .map((i) => [i.tenant_id, i.email]),
    );
  }

  private room(id: string) {
    return this.d.rooms.find((r) => r.id === id);
  }
  private building(id: string) {
    return this.d.buildings.find((b) => b.id === id);
  }
  private property(id: string) {
    return this.d.properties.find((p) => p.id === id);
  }
  private tenant(id: string) {
    return this.d.tenants.find((t) => t.id === id);
  }
  private activeContractFor(roomId: string) {
    return this.d.contracts.find((c) => c.room_id === roomId && c.status === "active");
  }

  private toRoomItem(roomId: string): RoomListItem {
    const room = this.room(roomId);
    if (!room) throw new Error("room not found");
    const contract = this.activeContractFor(room.id);
    const occupants = contract ? this.d.contractTenants.filter((ct) => ct.contract_id === contract.id && !ct.left_at).length : 0;
    const floor = this.d.floors.find((f) => f.id === room.floor_id);
    return {
      ...room,
      propertyName: this.property(room.property_id)?.name ?? "",
      buildingName: this.building(room.building_id)?.name ?? "",
      floorName: floor?.name ?? null,
      currentTenantName: contract ? (this.tenant(contract.primary_tenant_id)?.full_name ?? null) : null,
      occupantCount: occupants,
      activeContractId: contract?.id ?? null,
      contractEndDate: contract?.end_date ?? null,
      outstandingAmount: this.d.invoices.filter((i) => i.room_id === room.id).reduce((s, i) => s + outstandingOf(i), 0),
    };
  }

  private toContractItem(contractId: string): ContractListItem {
    const c = this.d.contracts.find((x) => x.id === contractId);
    if (!c) throw new Error("contract not found");
    const room = this.room(c.room_id);
    const tenant = this.tenant(c.primary_tenant_id);
    return {
      ...c,
      roomCode: room?.code ?? "",
      propertyName: room ? (this.property(room.property_id)?.name ?? "") : "",
      buildingName: room ? (this.building(room.building_id)?.name ?? "") : "",
      primaryTenantName: tenant?.full_name ?? "",
      primaryTenantPhone: tenant?.phone ?? "",
      occupantCount: this.d.contractTenants.filter((ct) => ct.contract_id === c.id && !ct.left_at).length,
      daysUntilEnd: daysBetween(this.today(), c.end_date),
    };
  }

  private toInvoiceItem(inv: Invoice): InvoiceListItem {
    const room = this.room(inv.room_id);
    return {
      ...inv,
      roomCode: room?.code ?? "",
      propertyName: room ? (this.property(room.property_id)?.name ?? "") : "",
      tenantName: this.tenant(inv.tenant_id)?.full_name ?? "",
      outstandingAmount: outstandingOf(inv),
    };
  }

  private toInvoiceDetail(inv: Invoice): InvoiceDetail {
    const room = this.room(inv.room_id);
    return {
      ...this.toInvoiceItem(inv),
      items: this.d.invoiceItems.filter((i) => i.invoice_id === inv.id).sort((a, b) => a.sort_order - b.sort_order),
      payments: this.d.payments.filter((p) => p.invoice_id === inv.id),
      tenantPhone: this.tenant(inv.tenant_id)?.phone ?? "",
      buildingName: room ? (this.building(room.building_id)?.name ?? "") : "",
      bankAccount: this.d.bankAccounts.find((b) => b.owner_id === inv.owner_id && b.is_default) ?? null,
      paymentDueDays: this.d.contracts.find((c) => c.id === inv.contract_id)?.payment_due_days ?? null,
    };
  }

  private toPaymentItem(paymentId: string): PaymentListItem {
    const p = this.d.payments.find((x) => x.id === paymentId);
    if (!p) throw new Error("payment not found");
    const inv = this.d.invoices.find((i) => i.id === p.invoice_id);
    return {
      ...p,
      invoiceNo: inv?.invoice_no ?? "",
      roomCode: inv ? (this.room(inv.room_id)?.code ?? "") : "",
      tenantName: inv ? (this.tenant(inv.tenant_id)?.full_name ?? "") : "",
      ownerName: this.d.profiles.find((x) => x.id === p.owner_id)?.full_name,
    };
  }

  private toMaintenanceItem(id: string): MaintenanceListItem {
    const m = this.d.maintenance.find((x) => x.id === id);
    if (!m) throw new Error("maintenance not found");
    const room = this.room(m.room_id);
    return {
      ...m,
      roomCode: room?.code ?? "",
      propertyName: room ? (this.property(room.property_id)?.name ?? "") : "",
      tenantName: m.tenant_id ? (this.tenant(m.tenant_id)?.full_name ?? null) : null,
      assigneeName: this.d.employees.find((e) => e.id === m.assigned_employee_id)?.full_name ?? null,
    };
  }

  private revenueSeries(ownerId: string, months: number): RevenuePoint[] {
    const out: RevenuePoint[] = [];
    for (let m = months - 1; m >= 0; m--) {
      const period = addMonthsToPeriod(this.d.currentPeriod, -m);
      const next = addMonthsToPeriod(period, 1);
      const invoiced = this.d.invoices
        .filter((i) => i.owner_id === ownerId && i.period === period && i.status !== "void" && i.status !== "draft")
        .reduce((s, i) => s + i.total_amount, 0);
      const collected = this.d.payments
        .filter((p) => p.owner_id === ownerId && p.status === "confirmed" && p.paid_at.slice(0, 10) >= period && p.paid_at.slice(0, 10) < next)
        .reduce((s, p) => s + p.amount, 0);
      out.push({ period, invoicedAmount: invoiced, collectedAmount: collected });
    }
    return out;
  }

  private tenantFor(userId: string) {
    return this.d.tenants.find((t) => t.user_id === userId);
  }
  private tenantContracts(userId: string) {
    const t = this.tenantFor(userId);
    if (!t) return [];
    const ids = new Set(this.d.contractTenants.filter((ct) => ct.tenant_id === t.id).map((ct) => ct.contract_id));
    return this.d.contracts.filter((c) => ids.has(c.id));
  }

  // ── owner side ───────────────────────────────────────────────────────────
  async getOwnerOverview(ownerId: string): Promise<OwnerOverview> {
    const rooms = this.d.rooms.filter((r) => r.owner_id === ownerId && !r.archived_at);
    const occupied = rooms.filter((r) => r.status === "occupied").length;
    const revenue = this.revenueSeries(ownerId, 12);
    const cur = revenue.at(-1)?.collectedAmount ?? 0;
    const prev = revenue.at(-2)?.collectedAmount ?? 0;
    const openInvoices = this.d.invoices.filter((i) => i.owner_id === ownerId && OPEN_INVOICE.has(i.status));
    const today = this.today();

    const activity: ActivityItem[] = [
      ...this.d.payments.filter((p) => p.owner_id === ownerId).map((p) => {
        const item = this.toPaymentItem(p.id);
        return { id: `pay-${p.id}`, type: "payment_received" as const, title: `Phòng ${item.roomCode} đã thanh toán`, description: `${item.tenantName} · ${item.invoiceNo}`, occurredAt: p.paid_at, amount: p.amount };
      }),
      ...this.d.maintenance.filter((m) => m.owner_id === ownerId).map((m) => {
        const item = this.toMaintenanceItem(m.id);
        const resolved = m.status === "resolved" || m.status === "closed";
        return { id: `mnt-${m.id}`, type: resolved ? ("maintenance_resolved" as const) : ("maintenance_reported" as const), title: resolved ? `Đã xử lý: ${m.title}` : `Yêu cầu sửa chữa: ${m.title}`, description: `Phòng ${item.roomCode} · ${item.propertyName}`, occurredAt: resolved && m.resolved_at ? m.resolved_at : m.created_at };
      }),
    ]
      .filter((a) => a.occurredAt.slice(0, 10) <= today)
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
      .slice(0, 8);

    return {
      totalRooms: rooms.length,
      occupiedRooms: occupied,
      vacantRooms: rooms.filter((r) => r.status === "vacant").length,
      maintenanceRooms: rooms.filter((r) => r.status === "maintenance").length,
      occupancyRate: rooms.length ? occupied / rooms.length : 0,
      monthRevenue: { value: cur, change: prev ? (cur - prev) / prev : null },
      outstandingAmount: openInvoices.reduce((s, i) => s + outstandingOf(i), 0),
      unpaidInvoices: openInvoices.length,
      overdueInvoices: openInvoices.filter((i) => displayInvoiceStatus(i).status === "overdue").length,
      expiringContracts: this.d.contracts.filter((c) => c.owner_id === ownerId && c.status === "active" && c.end_date >= today && c.end_date <= addDays(today, 30)).length,
      openMaintenance: this.d.maintenance.filter((m) => m.owner_id === ownerId && OPEN_MAINTENANCE.has(m.status)).length,
      revenueSeries: revenue.slice(-6),
      occupancySeries: revenue.slice(-6).map((p, i, arr) => ({
        period: p.period,
        // sample trend: ramps toward today's real occupancy
        occupancyRate: Math.max(0, Math.min(1, (rooms.length ? occupied / rooms.length : 0) - (arr.length - 1 - i) * 0.025)),
      })),
      recentActivity: activity,
    };
  }

  async listProperties(ownerId: string): Promise<PropertyWithStats[]> {
    return this.d.properties
      .filter((p) => p.owner_id === ownerId)
      .map((p) => {
        const rooms = this.d.rooms.filter((r) => r.property_id === p.id && !r.archived_at);
        return {
          ...p,
          buildingCount: this.d.buildings.filter((b) => b.property_id === p.id).length,
          roomCount: rooms.length,
          occupiedCount: rooms.filter((r) => r.status === "occupied").length,
        };
      });
  }

  async listBuildings(ownerId: string, filters?: { propertyId?: string }): Promise<BuildingWithStats[]> {
    return this.d.buildings
      .filter((b) => b.owner_id === ownerId && (!filters?.propertyId || b.property_id === filters.propertyId))
      .map((b) => {
        const rooms = this.d.rooms.filter((r) => r.building_id === b.id && !r.archived_at);
        return {
          ...b,
          propertyName: this.property(b.property_id)?.name ?? "",
          roomCount: rooms.length,
          occupiedCount: rooms.filter((r) => r.status === "occupied").length,
          floors: this.d.floors.filter((f) => f.building_id === b.id).sort((a, c) => a.level - c.level),
        };
      });
  }

  async listRooms(ownerId: string, filters?: RoomFilters): Promise<RoomListItem[]> {
    const q = filters?.search ? normalize(filters.search) : null;
    return this.d.rooms
      .filter(
        (r) =>
          r.owner_id === ownerId &&
          (!filters?.propertyId || r.property_id === filters.propertyId) &&
          (!filters?.buildingId || r.building_id === filters.buildingId) &&
          (!filters?.status || r.status === filters.status) &&
          !r.archived_at === !filters?.archived,
      )
      .map((r) => this.toRoomItem(r.id))
      .filter((r) => !q || normalize(`${r.code} ${r.currentTenantName ?? ""} ${r.buildingName}`).includes(q));
  }

  /** The sample data has no equipment. */
  async listRoomEquipment(): Promise<RoomEquipmentItem[]> {
    return [];
  }

  async getRoom(ownerId: string, roomId: string): Promise<RoomDetail | null> {
    const room = this.room(roomId);
    if (!room || room.owner_id !== ownerId) return null;
    const item = this.toRoomItem(roomId);
    const contract = this.activeContractFor(roomId);
    return {
      ...item,
      services: this.d.roomServices
        .filter((rs) => rs.room_id === roomId && rs.is_active)
        .map((rs) => {
          const service = this.d.services.find((s) => s.id === rs.service_id) as Service;
          return { service, unitPriceAmount: rs.unit_price_amount ?? service.unit_price_amount, ownPriceAmount: rs.unit_price_amount, quantity: rs.quantity };
        }),
      activeContract: contract ? this.toContractItem(contract.id) : null,
      recentInvoices: this.d.invoices.filter((i) => i.room_id === roomId).sort((a, b) => b.period.localeCompare(a.period)).slice(0, 6).map((i) => this.toInvoiceItem(i)),
      recentReadings: this.d.readings.filter((r) => r.room_id === roomId).sort((a, b) => b.period.localeCompare(a.period)).slice(0, 6),
      // the demo dataset has no handover equipment (sample data is not extended); the panel shows its empty state
      assets: [],
      assetsAvailable: true,
    };
  }

  async listTenants(ownerId: string, filters?: { search?: string; status?: TenantStatus }): Promise<TenantListItem[]> {
    const q = filters?.search ? normalize(filters.search) : null;
    return this.d.tenants
      .filter((t) => t.owner_id === ownerId && (!filters?.status || t.status === filters.status))
      .filter((t) => !q || normalize(`${t.full_name} ${t.phone}`).includes(q))
      .map((t) => {
        const link = this.d.contractTenants.find((ct) => ct.tenant_id === t.id && !ct.left_at);
        const contract = link ? this.d.contracts.find((c) => c.id === link.contract_id && c.status === "active") : undefined;
        const room = contract ? this.room(contract.room_id) : undefined;
        return {
          ...t,
          roomCode: room?.code ?? null,
          propertyName: room ? (this.property(room.property_id)?.name ?? null) : null,
          activeContractId: contract?.id ?? null,
          outstandingAmount: this.d.invoices.filter((i) => i.tenant_id === t.id).reduce((s, i) => s + outstandingOf(i), 0),
          pendingInvitationEmail: t.user_id ? null : (this.pendingInvites().get(t.id) ?? null),
        };
      });
  }

  async listContracts(ownerId: string, filters?: { status?: ContractStatus }): Promise<ContractListItem[]> {
    return this.d.contracts
      .filter((c) => c.owner_id === ownerId && (!filters?.status || c.status === filters.status))
      .map((c) => this.toContractItem(c.id))
      .sort((a, b) => a.daysUntilEnd - b.daysUntilEnd);
  }

  async listLatestReadingsBefore(ownerId: string, period: string, monthsBack = 12): Promise<UtilityReading[]> {
    const from = addMonthsToPeriod(period, -monthsBack);
    const best = new Map<string, UtilityReading>();
    for (const r of this.d.readings) {
      if (r.owner_id !== ownerId || r.period >= period || r.period < from) continue;
      const k = `${r.room_id}:${r.utility_type}`;
      const cur = best.get(k);
      if (!cur || r.period > cur.period) best.set(k, r);
    }
    return [...best.values()];
  }

  async listReadingsBetween(ownerId: string, from: string, to: string): Promise<UtilityReading[]> {
    return this.d.readings.filter((r) => r.owner_id === ownerId && r.period >= from && r.period <= to);
  }

  async listUtilityReadings(ownerId: string, filters: { period: string; utilityType?: UtilityType }): Promise<UtilityReadingListItem[]> {
    return this.d.readings
      .filter((r) => r.owner_id === ownerId && r.period === filters.period && (!filters.utilityType || r.utility_type === filters.utilityType))
      .map((r) => {
        const room = this.room(r.room_id);
        return { ...r, roomCode: room?.code ?? "", buildingName: room ? (this.building(room.building_id)?.name ?? "") : "", consumption: calcConsumption(r) };
      })
      .sort((a, b) => a.roomCode.localeCompare(b.roomCode));
  }

  async listInvoices(ownerId: string, filters?: InvoiceFilters): Promise<InvoiceListItem[]> {
    const q = filters?.search ? normalize(filters.search) : null;
    return this.d.invoices
      .filter((i) => i.owner_id === ownerId && (!filters?.status || i.status === filters.status) && (!filters?.period || i.period === filters.period))
      .map((i) => this.toInvoiceItem(i))
      .filter((i) => !q || normalize(`${i.invoice_no} ${i.roomCode} ${i.tenantName} ${i.payment_code}`).includes(q))
      .sort((a, b) => b.period.localeCompare(a.period) || a.roomCode.localeCompare(b.roomCode));
  }

  async getInvoice(ownerId: string, invoiceId: string): Promise<InvoiceDetail | null> {
    const inv = this.d.invoices.find((i) => i.id === invoiceId && i.owner_id === ownerId);
    return inv ? this.toInvoiceDetail(inv) : null;
  }

  async listPayments(ownerId: string, filters?: { from?: string; to?: string }): Promise<PaymentListItem[]> {
    return this.d.payments
      .filter((p) => p.owner_id === ownerId && (!filters?.from || p.paid_at.slice(0, 10) >= filters.from) && (!filters?.to || p.paid_at.slice(0, 10) <= filters.to))
      .sort((a, b) => b.paid_at.localeCompare(a.paid_at))
      .map((p) => this.toPaymentItem(p.id));
  }

  async listMaintenanceRequests(ownerId: string, filters?: { status?: MaintenanceStatus }): Promise<MaintenanceListItem[]> {
    return this.d.maintenance
      .filter((m) => m.owner_id === ownerId && (!filters?.status || m.status === filters.status))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((m) => this.toMaintenanceItem(m.id));
  }

  async listEmployees(ownerId: string): Promise<EmployeeListItem[]> {
    return this.d.employees
      .filter((e) => e.owner_id === ownerId)
      .map((e) => ({
        ...e,
        assignments: this.d.employeeAssignments
          .filter((a) => a.employee_id === e.id)
          .map((a) => ({ propertyId: a.property_id, propertyName: this.property(a.property_id)?.name ?? "", buildingName: a.building_id ? (this.building(a.building_id)?.name ?? null) : null })),
      }));
  }

  async listOwnerActivity(ownerId: string, filters?: { actorId?: string; before?: number }): Promise<OwnerActivityPage> {
    const logs = this.d.auditLogs
      .filter((l) => l.owner_id === ownerId && (!filters?.actorId || l.actor_id === filters.actorId) && (!filters?.before || l.id < filters.before))
      .reverse();
    const items = logs.flatMap((l) => {
      // the sample rows carry an older action name and only the amount
      const payment = this.d.payments.find((p) => p.id === l.entity_id);
      const text = describeActivity(payment ? { ...l, action: "payments.insert", after: { ...payment } } : l, {
        room: (id) => this.room(id)?.code,
        invoice: (id) => {
          const inv = this.d.invoices.find((i) => i.id === id);
          return inv ? { no: inv.invoice_no, roomId: inv.room_id } : undefined;
        },
        employee: (id) => this.d.employees.find((e) => e.id === id)?.full_name,
        contractRoom: (id) => this.d.contracts.find((c) => c.id === id)?.room_id,
      });
      return text ? [{ id: l.id, at: l.created_at, text, actorId: l.actor_id, actorName: this.d.profiles.find((p) => p.id === l.actor_id)?.full_name ?? "Tự động" }] : [];
    });
    return { items, nextBefore: null };
  }

  async listServices(ownerId: string): Promise<Service[]> {
    return this.d.services.filter((s) => s.owner_id === ownerId);
  }

  async listBankAccounts(ownerId: string): Promise<BankAccount[]> {
    return this.d.bankAccounts.filter((b) => b.owner_id === ownerId);
  }

  async listExpenses(ownerId: string, { from, to }: { from: string; to: string }): Promise<ExpenseListItem[]> {
    const own = <T extends { owner_id: string }>(xs: T[]) => xs.filter((x) => x.owner_id === ownerId);
    return expenseItems({ typed: [], repairs: own(this.d.maintenance), rooms: own(this.d.rooms), properties: own(this.d.properties), from, to });
  }

  async getRevenueReport(ownerId: string, filters: { months: number }): Promise<RevenuePoint[]> {
    return this.revenueSeries(ownerId, Math.min(Math.max(filters.months, 1), 24));
  }

  async getOwnerSubscription(ownerId: string): Promise<SubscriptionWithPlan | null> {
    const sub = this.d.subscriptions.find((s) => s.owner_id === ownerId);
    const plan = sub && this.d.plans.find((p) => p.id === sub.plan_id);
    if (!sub || !plan) return null;
    return {
      ...sub,
      plan,
      usage: {
        properties: this.d.properties.filter((p) => p.owner_id === ownerId).length,
        rooms: this.d.rooms.filter((r) => r.owner_id === ownerId && !r.archived_at).length,
        employees: this.d.employees.filter((e) => e.owner_id === ownerId && e.status !== "disabled").length,
        aiRequests: 37,
      },
    };
  }

  // ── shared ───────────────────────────────────────────────────────────────
  async listSubscriptionPlans(): Promise<SubscriptionPlan[]> {
    return [...this.d.plans].sort((a, b) => a.sort_order - b.sort_order);
  }

  async listNotifications(userId: string): Promise<Notification[]> {
    return this.d.notifications.filter((n) => n.recipient_user_id === userId).sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  // ── tenant portal ────────────────────────────────────────────────────────
  async getTenantHome(userId: string): Promise<TenantHome | null> {
    const tenant = this.tenantFor(userId);
    if (!tenant) return null;
    const contract = this.tenantContracts(userId).find((c) => c.status === "active");
    const invoices = await this.listTenantInvoices(userId);
    const readings = contract ? this.d.readings.filter((r) => r.room_id === contract.room_id) : [];
    const latest = (t: UtilityType) => readings.filter((r) => r.utility_type === t).sort((a, b) => b.period.localeCompare(a.period))[0];
    const latestReadings: TenantHome["latestReadings"] = {};
    const e = latest("electricity");
    const w = latest("water");
    if (e) latestReadings.electricity = e;
    if (w) latestReadings.water = w;
    return {
      tenant,
      room: contract ? this.toRoomItem(contract.room_id) : null,
      contract: contract ? this.toContractItem(contract.id) : null,
      currentInvoice: invoices.find((i) => OPEN_INVOICE.has(i.status)) ?? invoices[0] ?? null,
      outstandingAmount: invoices.reduce((s, i) => s + i.outstandingAmount, 0),
      openMaintenance: (await this.listTenantMaintenance(userId)).filter((m) => OPEN_MAINTENANCE.has(m.status)).length,
      unreadNotifications: this.d.notifications.filter((n) => n.recipient_user_id === userId && !n.read_at).length,
      latestReadings,
    };
  }

  async getTenantContract(userId: string): Promise<TenantContract | null> {
    return (await this.listTenantContracts(userId))[0] ?? null;
  }

  async listTenantContracts(userId: string): Promise<TenantContract[]> {
    const tenantId = this.tenantFor(userId)?.id;
    return this.tenantContracts(userId)
      .map((c) => ({
        ...this.toContractItem(c.id),
        leftAt: this.d.contractTenants.find((ct) => ct.contract_id === c.id && ct.tenant_id === tenantId)?.left_at ?? null,
      }))
      .sort((a, b) => Number(b.status === "active" && !b.leftAt) - Number(a.status === "active" && !a.leftAt) || b.start_date.localeCompare(a.start_date));
  }

  async listTenantInvoices(userId: string): Promise<InvoiceListItem[]> {
    const ids = new Set(this.tenantContracts(userId).map((c) => c.id));
    return this.d.invoices
      .filter((i) => ids.has(i.contract_id) && i.status !== "draft")
      .sort((a, b) => b.period.localeCompare(a.period))
      .map((i) => this.toInvoiceItem(i));
  }

  async getTenantInvoice(userId: string, invoiceId: string): Promise<InvoiceDetail | null> {
    const ids = new Set(this.tenantContracts(userId).map((c) => c.id));
    const inv = this.d.invoices.find((i) => i.id === invoiceId && ids.has(i.contract_id) && i.status !== "draft");
    return inv ? this.toInvoiceDetail(inv) : null;
  }

  async listTenantPayments(userId: string): Promise<PaymentListItem[]> {
    const invoiceIds = new Set((await this.listTenantInvoices(userId)).map((i) => i.id));
    return this.d.payments
      .filter((p) => invoiceIds.has(p.invoice_id))
      .sort((a, b) => b.paid_at.localeCompare(a.paid_at))
      .map((p) => this.toPaymentItem(p.id));
  }

  async listTenantUtilityReadings(userId: string): Promise<UtilityReading[]> {
    const contracts = this.tenantContracts(userId);
    return this.d.readings.filter((r) => contracts.some((c) => c.room_id === r.room_id && r.period.slice(0, 7) >= c.start_date.slice(0, 7))).sort((a, b) => b.period.localeCompare(a.period));
  }

  async listTenantMaintenance(userId: string): Promise<MaintenanceListItem[]> {
    const tenant = this.tenantFor(userId);
    if (!tenant) return [];
    return this.d.maintenance
      .filter((m) => m.tenant_id === tenant.id || m.reported_by === userId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((m) => this.toMaintenanceItem(m.id));
  }

  // ── admin ────────────────────────────────────────────────────────────────
  private sampleOwners(): OwnerAccountListItem[] {
    const demoOwner = this.d.profiles.find((p) => p.id === DEMO_IDS.owner);
    const others: Array<[string, string, string, OwnerAccountListItem["verificationStatus"], number, number, string | null]> = [
      ["Phạm Thị Lan", "lan.pham@example.com", "free", "pending", 1, 8, null],
      ["Đỗ Hoàng Long", "long.do@example.com", "business", "approved", 6, 142, null],
      ["Bùi Ngọc Trang", "trang.bui@example.com", "pro", "approved", 2, 36, null],
      ["Võ Đức Nam", "nam.vo@example.com", "free", "none", 1, 5, "Nhiều phản ánh lừa đảo đặt cọc, tạm khóa để xác minh."],
      ["Huỳnh Gia Bảo", "bao.huynh@example.com", "pro", "rejected", 3, 54, null],
    ];
    return [
      {
        ownerId: DEMO_IDS.owner,
        fullName: demoOwner?.full_name ?? "",
        email: demoOwner?.email ?? null,
        phone: demoOwner?.phone ?? null,
        planCode: "pro",
        verificationStatus: "approved",
        propertyCount: this.d.properties.length,
        roomCount: this.d.rooms.length,
        createdAt: demoOwner?.created_at ?? this.d.now.toISOString(),
        lockedAt: null,
        lockedReason: null,
      },
      ...others.map(([fullName, email, planCode, verificationStatus, propertyCount, roomCount, lockedReason], i) => ({
        ownerId: `00000000-0000-4000-8f00-${String(i + 1).padStart(12, "0")}`,
        fullName,
        email,
        phone: null,
        planCode,
        verificationStatus,
        propertyCount,
        roomCount,
        createdAt: `${addMonthsToPeriod(this.d.currentPeriod, -(i + 2))}T09:00:00+07:00`,
        lockedAt: lockedReason ? `${addDays(this.today(), -3)}T10:00:00+07:00` : null,
        lockedReason,
      })),
    ];
  }

  async getPlatformOverview(): Promise<PlatformOverview> {
    const owners = this.sampleOwners();
    const month = this.d.currentPeriod;
    return {
      totalOwners: owners.length,
      activeOwners: owners.filter((o) => o.planCode).length,
      pendingVerifications: owners.filter((o) => o.verificationStatus === "pending").length,
      totalProperties: owners.reduce((s, o) => s + o.propertyCount, 0),
      totalRooms: owners.reduce((s, o) => s + o.roomCount, 0),
      totalTenants: this.d.tenants.length + 180,
      monthGmvAmount: this.d.payments.filter((p) => p.paid_at.slice(0, 10) >= month).reduce((s, p) => s + p.amount, 0),
      activeSubscriptions: owners.reduce<Record<string, number>>((acc, o) => {
        if (o.planCode) acc[o.planCode] = (acc[o.planCode] ?? 0) + 1;
        return acc;
      }, {}),
      ownerGrowth: Array.from({ length: 6 }, (_, i) => ({ period: addMonthsToPeriod(month, i - 5), owners: Math.max(1, i + 1) })),
    };
  }

  async listOwners(): Promise<OwnerAccountListItem[]> {
    return this.sampleOwners();
  }

  async listOwnerVerifications(): Promise<OwnerVerificationListItem[]> {
    const owners = this.sampleOwners();
    const real = this.d.verifications.map((v) => {
      const p = this.d.profiles.find((x) => x.id === v.owner_id);
      return { ...v, ownerName: p?.full_name ?? "", ownerEmail: p?.email ?? null };
    });
    const pending = owners
      .filter((o) => o.verificationStatus === "pending" || o.verificationStatus === "rejected")
      .map((o, i) => ({
        id: `00000000-0000-4000-8e00-${String(i + 1).padStart(12, "0")}`,
        owner_id: o.ownerId,
        status: o.verificationStatus === "pending" ? ("pending" as const) : ("rejected" as const),
        business_name: `Nhà trọ ${o.fullName.split(" ").at(-1)}`,
        tax_code: null,
        id_number_last4: String(3000 + i * 111),
        // sample storage paths in the owner's own folder: the admin's "view" step is exercised; demo never signs a URL
        document_paths: [`${o.ownerId}/verification/demo-cccd-front.jpg`, `${o.ownerId}/verification/demo-business-licence.pdf`],
        submitted_at: o.createdAt,
        reviewed_by: o.verificationStatus === "rejected" ? DEMO_IDS.admin : null,
        reviewed_at: o.verificationStatus === "rejected" ? o.createdAt : null,
        rejection_reason: o.verificationStatus === "rejected" ? "Ảnh giấy tờ bị mờ, vui lòng tải lại." : null,
        created_at: o.createdAt,
        updated_at: o.createdAt,
        ownerName: o.fullName,
        ownerEmail: o.email,
      }));
    return [...pending, ...real];
  }

  async listPlatformPayments(): Promise<PaymentListItem[]> {
    return [...this.d.payments].sort((a, b) => b.paid_at.localeCompare(a.paid_at)).slice(0, 50).map((p) => this.toPaymentItem(p.id));
  }

  // ── contract requests ────────────────────────────────────────────────────
  async listContractRequests(ownerId: string, filters?: { status?: ContractRequestStatus }): Promise<ContractRequestListItem[]> {
    return this.d.contractRequests
      .filter((r) => r.owner_id === ownerId && (!filters?.status || r.status === filters.status))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((r) => {
        const c = this.d.contracts.find((x) => x.id === r.contract_id);
        return {
          ...r,
          contractNo: c?.contract_no ?? "",
          roomCode: c ? (this.room(c.room_id)?.code ?? "") : "",
          tenantName: this.tenant(r.tenant_id)?.full_name ?? "",
          contractEndDate: c?.end_date ?? r.desired_date,
        };
      });
  }

  async listTenantContractRequests(userId: string): Promise<ContractRequest[]> {
    const tenantIds = new Set(this.d.tenants.filter((t) => t.user_id === userId).map((t) => t.id));
    return this.d.contractRequests.filter((r) => tenantIds.has(r.tenant_id)).sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  // ── platform revenue / plans / monitoring (admin) ────────────────────────
  /** Same formula as production (computePlatformRevenue) over the sample owners' live subscriptions. */
  async getPlatformRevenue(): Promise<PlatformRevenue> {
    const start = `${this.d.currentPeriod}T00:00:00+07:00`;
    const end = `${addMonthsToPeriod(this.d.currentPeriod, 1)}T00:00:00+07:00`;
    const subs: Array<Pick<Subscription, "plan_id" | "status" | "current_period_start" | "current_period_end">> = this.sampleOwners()
      .filter((o) => o.planCode && !o.lockedAt)
      .map((o, i) => ({
        plan_id: this.d.plans.find((p) => p.code === o.planCode)?.id ?? "",
        // one sample landlord pays yearly, one is late on renewal
        status: o.fullName === "Huỳnh Gia Bảo" ? ("past_due" as const) : ("active" as const),
        current_period_start: start,
        current_period_end: i === 2 ? `${addMonthsToPeriod(this.d.currentPeriod, 12)}T00:00:00+07:00` : end,
      }));
    return computePlatformRevenue(subs, this.d.plans);
  }

  async listAllSubscriptionPlans(): Promise<SubscriptionPlan[]> {
    return [...this.d.plans].sort((a, b) => a.sort_order - b.sort_order);
  }

  async getSystemMonitoring(filters?: { days?: number }): Promise<SystemMonitoring> {
    const days = Math.min(Math.max(filters?.days ?? 7, 1), 90);
    const today = this.today();
    const byDay = Array.from({ length: days }, (_, i) => {
      const day = addDays(today, i - days + 1);
      const messages = 18 + ((i * 7) % 11);
      return { day, messages, tokensIn: messages * 2400, tokensOut: messages * 380 };
    });
    const tokensIn = byDay.reduce((s, d) => s + d.tokensIn, 0);
    const tokensOut = byDay.reduce((s, d) => s + d.tokensOut, 0);
    const messages = byDay.reduce((s, d) => s + d.messages, 0);
    const at = (d: number, h: number) => `${addDays(today, -d)}T${String(h).padStart(2, "0")}:15:00+07:00`;
    const owner = this.d.profiles.find((p) => p.id === DEMO_IDS.owner)?.full_name ?? null;
    const runs = this.d.cronRuns.filter((r) => r.started_at.slice(0, 10) > addDays(today, -days));
    const latest = this.d.cronRuns.reduce<typeof this.d.cronRuns[number] | null>((a, r) => (!a || r.started_at > a.started_at ? r : a), null);
    return {
      days,
      webhooks: {
        byStatus: { matched: 214, partial: 9, overpaid: 2, unmatched: 3, manual: 1, ignored: 4 },
        withError: 1,
        problems: [
          { id: "00000000-0000-4000-8d10-000000000001", providerEventId: "5521873", amount: 3_150_000, matchStatus: "unmatched", error: null, receivedAt: at(0, 9), transferType: "in", accountLast4: "4567", ownerName: owner },
          { id: "00000000-0000-4000-8d10-000000000002", providerEventId: "5519940", amount: 2_800_000, matchStatus: "unmatched", error: null, receivedAt: at(1, 20), transferType: "in", accountLast4: "4567", ownerName: owner },
          { id: "00000000-0000-4000-8d10-000000000003", providerEventId: "5517302", amount: 500_000, matchStatus: "manual", error: "AMBIGUOUS_PAYMENT_CODE", receivedAt: at(3, 14), transferType: "in", accountLast4: "8812", ownerName: "Đỗ Hoàng Long" },
          { id: "00000000-0000-4000-8d10-000000000004", providerEventId: "5514410", amount: 1_200_000, matchStatus: "unmatched", error: null, receivedAt: at(5, 11), transferType: "in", accountLast4: "0931", ownerName: null },
        ],
      },
      ai: {
        conversations: Math.round(messages / 3),
        userMessages: messages,
        assistantMessages: messages,
        tokensIn,
        tokensOut,
        activeOwners: 4,
        byDay,
        estimatedCostAmount: estimateAiCostAmount(tokensIn, tokensOut),
      },
      cron: {
        latest: latest
          ? [{ jobName: latest.job_name, status: latest.status, startedAt: latest.started_at, finishedAt: latest.finished_at, rowsAffected: latest.rows_affected, error: latest.error }]
          : [],
        failures: runs.filter((r) => r.status === "failed").map((r) => ({ id: r.id, jobName: r.job_name, startedAt: r.started_at, error: r.error })),
        runs: runs.length,
      },
    };
  }

  async listAuditLogs(filters?: { limit?: number; before?: number; platformOnly?: boolean }): Promise<AuditLogPage> {
    const name = (id: string | null) => this.d.profiles.find((p) => p.id === id)?.full_name ?? null;
    const items = this.d.auditLogs
      .filter((l) => (!filters?.before || l.id < filters.before) && !filters?.platformOnly) // the sample rows are all payments
      .slice(-(filters?.limit ?? 50))
      .reverse()
      .map((l) => ({
        id: l.id, createdAt: l.created_at, action: l.action, actorKind: l.actor_id ? ("owner" as const) : ("system" as const),
        actorName: name(l.actor_id), ownerName: name(l.owner_id), reason: null, planCode: null,
      }));
    return { items, nextBefore: null };
  }

  async listEmployeeAccounts(): Promise<EmployeeAccountListItem[]> {
    return this.d.employees.map((e) => ({
      id: e.id, fullName: e.full_name, email: e.email, role: e.role, status: e.status,
      ownerName: this.d.profiles.find((p) => p.id === e.owner_id)?.full_name ?? "",
      propertyCount:
        e.role === "MANAGER"
          ? this.d.properties.filter((p) => p.owner_id === e.owner_id).length
          : new Set(this.d.employeeAssignments.filter((a) => a.employee_id === e.id).map((a) => a.property_id)).size,
      createdAt: e.created_at,
    }));
  }

  async getRoleCounts(): Promise<Partial<Record<AppRole, number>>> {
    const counts: Partial<Record<AppRole, number>> = {};
    for (const r of this.d.userRoles) counts[r.role] = (counts[r.role] ?? 0) + 1;
    return { ...counts, OWNER: this.sampleOwners().length };
  }

  // ── owner operations ──────────────────────────────────────────────────
  async listPaymentMatchQueue(ownerId: string): Promise<PaymentMatchQueueItem[]> {
    const appliedBy = new Map<string, number>();
    for (const p of this.d.payments) {
      if (p.status === "confirmed" && p.webhook_event_id) appliedBy.set(p.webhook_event_id, (appliedBy.get(p.webhook_event_id) ?? 0) + p.amount);
    }
    const unapplied = (e: { id: string; amount: number }) => Math.max(e.amount - (appliedBy.get(e.id) ?? 0), 0);
    return this.d.webhookEvents
      .filter((e) => e.owner_id === ownerId && e.transfer_type === "in" && e.amount > 0)
      .filter((e) => ["unmatched", "manual", "overpaid"].includes(e.match_status) && unapplied(e) > 0)
      .sort((a, b) => b.received_at.localeCompare(a.received_at))
      .map((e) => ({
        id: e.id,
        amount: unapplied(e),
        bankAmount: e.amount,
        content: e.content,
        referenceCode: e.reference_code,
        transactionAt: e.transaction_at,
        receivedAt: e.received_at,
        matchStatus: e.match_status,
        reason: e.error,
        accountLast4: e.account_number.slice(-4),
        appliedInvoiceIds: this.d.payments.filter((p) => p.status === "confirmed" && p.webhook_event_id === e.id).map((p) => p.invoice_id),
      }));
  }

  async listUtilityRates(ownerId: string): Promise<UtilityRate[]> {
    return this.d.utilityRates.filter((r) => r.owner_id === ownerId).sort((a, b) => b.effective_from.localeCompare(a.effective_from));
  }
}
