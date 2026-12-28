/**
 * SupabaseDataSource — real implementation of SmartHostDataSource.
 *
 * The caller passes a Supabase client bound to the user's session, so Postgres RLS scopes every query; every
 * query ALSO filters by owner_id / user id explicitly (defense in depth, and correct results for users who hold
 * several roles, e.g. an OWNER who also rents a room elsewhere).
 *
 * Joins are done in TypeScript over flat, owner-scoped queries run in parallel. This is deliberate: the schema
 * uses composite (owner_id, id) foreign keys, which makes PostgREST embedded-resource detection ambiguous for
 * several relations. If a list becomes hot, move it to a SQL view / RPC (see docs/DATABASE_DESIGN.md).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ActivityItem,
  AuditLog,
  AppRole,
  AuditLogListItem,
  AuditLogPage,
  BankAccount,
  Building,
  BuildingWithStats,
  ContractListItem,
  ContractStatus,
  ContractTenant,
  Employee,
  EmployeeAssignment,
  EmployeeAccountListItem,
  EmployeeListItem,
  Expense,
  Floor,
  Invoice,
  InvoiceDetail,
  InvoiceFilters,
  InvoiceItem,
  InvoiceListItem,
  MaintenanceListItem,
  MaintenanceRequest,
  MaintenanceStatus,
  Notification,
  OccupancyPoint,
  OwnerAccountListItem,
  OwnerActivityPage,
  OwnerOverview,
  OwnerVerification,
  OwnerVerificationListItem,
  Payment,
  PaymentListItem,
  PaymentMatchQueueItem,
  PaymentWebhookEvent,
  PlatformOverview,
  Profile,
  Property,
  PropertyWithStats,
  RentalContract,
  RevenuePoint,
  Room,
  RoomAsset,
  RoomDetail,
  RoomEquipmentItem,
  RoomFilters,
  RoomListItem,
  TenantContract,
  RoomService,
  Service,
  SmartHostDataSource,
  Subscription,
  SubscriptionPlan,
  SubscriptionWithPlan,
  Tenant,
  TenantInvitation,
  TenantHome,
  TenantListItem,
  TenantStatus,
  UtilityRate,
  UtilityReading,
  UtilityReadingListItem,
  UtilityType,
} from "@smarthost/types";
import { ACTIVITY_ENTITIES, describeActivity, addDays, addMonthsToPeriod, calcConsumption, daysBetween, displayInvoiceStatus, outstandingOf, periodOf, todayVN } from "@smarthost/shared";
import { byId, countOf, DataSourceError, groupBy, many, manyAll, manyAllIn, maybeOne, num, PAGE_SIZE, searchKey, vnDayStart } from "./query";
import { isSchemaMissing } from "../errors";
import { baselineAfterMoveOut } from "../mutations/meter-split";
import { expenseItems } from "../expense-items";
import { loadHandovers } from "./handovers";
import { portalAdminReads } from "./portal-admin-reads";

const OPEN_INVOICE_STATUSES = ["issued", "partially_paid", "overdue"] as const;
const OPEN_MAINTENANCE_STATUSES = ["open", "assigned", "in_progress"] as const;
/** Manual-matching queue: newest transfers first; older ones stay reachable after these are handled. */
const MATCH_QUEUE_LIMIT = 200;
/** Webhook outcomes that leave money unapplied (overpaid also covers "invoice was already paid"). */
const MATCH_QUEUE_STATUSES = ["unmatched", "manual", "overpaid"];

/** Normalize numeric columns that may arrive as strings. */
function normInvoice(i: Invoice): Invoice {
  return {
    ...i,
    subtotal_amount: num(i.subtotal_amount),
    discount_amount: num(i.discount_amount),
    total_amount: num(i.total_amount),
    paid_amount: num(i.paid_amount),
  };
}
/** A renter as STAFF sees them: name + phone; every personal field is unknown (null), never guessed. */
function contactOnly(c: Pick<Tenant, "id" | "owner_id" | "user_id" | "full_name" | "phone" | "status" | "created_at" | "updated_at">): Tenant {
  return {
    ...c,
    email: null,
    date_of_birth: null,
    gender: null,
    id_number_hash: null,
    id_number_last4: null,
    id_consent_at: null,
    permanent_address: null,
    occupation: null,
    emergency_contact_name: null,
    emergency_contact_phone: null,
    notes: null,
    residence_registered_on: null,
    residence_expires_on: null,
  };
}
/** One reading per (room, meter): the one with the latest period. */
function latestPerMeter(rows: UtilityReading[]): UtilityReading[] {
  const best = new Map<string, UtilityReading>();
  for (const r of rows) {
    const k = `${r.room_id}:${r.utility_type}`;
    const cur = best.get(k);
    if (!cur || r.period > cur.period) best.set(k, r);
  }
  return [...best.values()];
}

function normReading(r: UtilityReading): UtilityReading {
  return { ...r, previous_value: num(r.previous_value), current_value: num(r.current_value) };
}
function safeConsumption(r: UtilityReading): number {
  try {
    return calcConsumption(r);
  } catch {
    return 0;
  }
}
/** "2026-12-20" → "2026-12-01" */
const monthOf = (date: string): string => `${date.slice(0, 7)}-01`;

function periodOfTimestamp(ts: string): string {
  return periodOf(new Date(ts));
}

export function createSupabaseDataSource(client: SupabaseClient): SmartHostDataSource {
  const db = client;

  // ── shared loaders (owner scope) ────────────────────────────────────────
  const loadProperties = (ownerId: string) =>
    manyAll<Property>(() => db.from("properties").select("*").eq("owner_id", ownerId).order("name").order("id"), "khu trọ");
  const loadBuildings = (ownerId: string) =>
    manyAll<Building>(() => db.from("buildings").select("*").eq("owner_id", ownerId).order("code").order("id"), "tòa nhà");
  const loadFloors = (ownerId: string) =>
    manyAll<Floor>(() => db.from("floors").select("*").eq("owner_id", ownerId).order("level").order("id"), "tầng");
  // "Ngừng sử dụng" rooms (archived_at, 20261225000100) are hidden from lists, counts and occupancy. Filtered here, not
  // in SQL, so a database without that migration (no column → undefined) keeps working: undefined = in use.
  const inUse = (r: Pick<Room, "archived_at">) => !r.archived_at;
  const loadRoomsInUse = (ownerId: string) =>
    manyAll<Room>(() => db.from("rooms").select("*").eq("owner_id", ownerId).order("id"), "phòng").then((rs) => rs.filter(inUse));
  const loadRooms = (ownerId: string) =>
    manyAll<Room>(() => db.from("rooms").select("*").eq("owner_id", ownerId).order("code").order("id"), "phòng");
  type TenantContact = Pick<Tenant, "id" | "owner_id" | "user_id" | "full_name" | "phone" | "status" | "created_at" | "updated_at">;
  /**
   * Name + phone of the renters the caller works with. STAFF cannot read `tenants` rows (date of birth, address, CCCD),
   * only this function (20261231000100); a database without it still answers from the table.
   */
  const loadTenantsLite = async (ownerId: string): Promise<TenantContact[]> => {
    const probe = await db.rpc("tenant_contacts", { p_owner_id: ownerId }).order("id").range(0, PAGE_SIZE - 1);
    if (isSchemaMissing(probe.error)) {
      return manyAll<TenantContact>(
        () => db.from("tenants").select("id, owner_id, user_id, full_name, phone, status, created_at, updated_at").eq("owner_id", ownerId).order("id"),
        "người thuê",
      );
    }
    if (probe.error) throw new DataSourceError("người thuê", probe.error);
    const first = (probe.data ?? []) as TenantContact[];
    if (first.length < PAGE_SIZE) return first;
    return manyAll<TenantContact>(() => db.rpc("tenant_contacts", { p_owner_id: ownerId }).order("id"), "người thuê");
  };
  const loadActiveContracts = (ownerId: string) =>
    manyAll<RentalContract>(() => db.from("rental_contracts").select("*").eq("owner_id", ownerId).eq("status", "active").order("id"), "hợp đồng");
  const loadContractTenants = (ownerId: string) =>
    manyAll<ContractTenant>(() => db.from("contract_tenants").select("*").eq("owner_id", ownerId).order("contract_id").order("tenant_id"), "người ở cùng");
  const loadOpenInvoices = (ownerId: string) =>
    manyAll<Invoice>(
      () => db.from("invoices").select("*").eq("owner_id", ownerId).in("status", [...OPEN_INVOICE_STATUSES]).order("id"),
      "hóa đơn",
    ).then((rows) => rows.map(normInvoice));

  // ── room list items ─────────────────────────────────────────────────────
  async function buildRoomItems(ownerId: string, rooms: Room[]): Promise<RoomListItem[]> {
    if (rooms.length === 0) return [];
    const [properties, buildings, floors, contracts, links, tenants, openInvoices] = await Promise.all([
      loadProperties(ownerId),
      loadBuildings(ownerId),
      loadFloors(ownerId),
      loadActiveContracts(ownerId),
      loadContractTenants(ownerId),
      loadTenantsLite(ownerId),
      loadOpenInvoices(ownerId),
    ]);
    const propMap = byId(properties);
    const bMap = byId(buildings);
    const fMap = byId(floors);
    const tMap = byId(tenants);
    const contractByRoom = new Map(contracts.map((c) => [c.room_id, c]));
    const occupants = groupBy(links.filter((l) => !l.left_at), (l) => l.contract_id);
    const owedByRoom = groupBy(openInvoices, (i) => i.room_id);
    return rooms.map((room) => {
      const contract = contractByRoom.get(room.id);
      return {
        ...room,
        area_m2: room.area_m2 === null ? null : num(room.area_m2),
        base_rent_amount: num(room.base_rent_amount),
        deposit_amount: num(room.deposit_amount),
        propertyName: propMap.get(room.property_id)?.name ?? "",
        buildingName: bMap.get(room.building_id)?.name ?? "",
        floorName: room.floor_id ? (fMap.get(room.floor_id)?.name ?? null) : null,
        currentTenantName: contract ? (tMap.get(contract.primary_tenant_id)?.full_name ?? null) : null,
        occupantCount: contract ? (occupants.get(contract.id)?.length ?? 0) : 0,
        activeContractId: contract?.id ?? null,
        contractEndDate: contract?.end_date ?? null,
        outstandingAmount: (owedByRoom.get(room.id) ?? []).reduce((s, i) => s + outstandingOf(i), 0),
      };
    });
  }

  // ── contract list items ─────────────────────────────────────────────────
  async function buildContractItems(ownerId: string, contracts: RentalContract[]): Promise<ContractListItem[]> {
    if (contracts.length === 0) return [];
    const [rooms, properties, buildings, tenants, links] = await Promise.all([
      loadRooms(ownerId),
      loadProperties(ownerId),
      loadBuildings(ownerId),
      loadTenantsLite(ownerId),
      loadContractTenants(ownerId),
    ]);
    const rMap = byId(rooms);
    const pMap = byId(properties);
    const bMap = byId(buildings);
    const tMap = byId(tenants);
    const occupants = groupBy(links.filter((l) => !l.left_at), (l) => l.contract_id);
    const today = todayVN();
    return contracts.map((c) => {
      const room = rMap.get(c.room_id);
      const tenant = tMap.get(c.primary_tenant_id);
      return {
        ...c,
        rent_amount: num(c.rent_amount),
        deposit_amount: num(c.deposit_amount),
        roomCode: room?.code ?? "",
        propertyName: room ? (pMap.get(room.property_id)?.name ?? "") : "",
        buildingName: room ? (bMap.get(room.building_id)?.name ?? "") : "",
        primaryTenantName: tenant?.full_name ?? "",
        primaryTenantPhone: tenant?.phone ?? "",
        occupantCount: occupants.get(c.id)?.length ?? 0,
        daysUntilEnd: daysBetween(today, c.end_date),
      };
    });
  }

  // ── invoice list items ──────────────────────────────────────────────────
  async function buildInvoiceItems(ownerId: string, invoices: Invoice[]): Promise<InvoiceListItem[]> {
    if (invoices.length === 0) return [];
    const [rooms, properties, tenants] = await Promise.all([loadRooms(ownerId), loadProperties(ownerId), loadTenantsLite(ownerId)]);
    const rMap = byId(rooms);
    const pMap = byId(properties);
    const tMap = byId(tenants);
    return invoices.map((raw) => {
      const inv = normInvoice(raw);
      const room = rMap.get(inv.room_id);
      return {
        ...inv,
        roomCode: room?.code ?? "",
        propertyName: room ? (pMap.get(room.property_id)?.name ?? "") : "",
        tenantName: tMap.get(inv.tenant_id)?.full_name ?? "",
        outstandingAmount: outstandingOf(inv),
      };
    });
  }

  async function buildInvoiceDetail(inv: InvoiceListItem): Promise<InvoiceDetail> {
    const [items, payments, room, tenant, bank, contract] = await Promise.all([
      many<InvoiceItem>(db.from("invoice_items").select("*").eq("invoice_id", inv.id).order("sort_order"), "dòng hóa đơn"),
      many<Payment>(db.from("payments").select("*").eq("invoice_id", inv.id).order("paid_at"), "thanh toán"),
      maybeOne<Room>(db.from("rooms").select("*").eq("id", inv.room_id).maybeSingle(), "phòng"),
      maybeOne<Pick<Tenant, "phone">>(db.from("tenants").select("phone").eq("id", inv.tenant_id).maybeSingle(), "người thuê"),
      maybeOne<BankAccount>(
        db.from("bank_accounts").select("*").eq("owner_id", inv.owner_id).eq("is_default", true).maybeSingle(),
        "tài khoản nhận tiền",
      ),
      maybeOne<Pick<RentalContract, "payment_due_days">>(
        db.from("rental_contracts").select("payment_due_days").eq("id", inv.contract_id).maybeSingle(),
        "hợp đồng",
      ),
    ]);
    // STAFF cannot read the renter's row; the phone comes from the contact list (best effort: no phone → no call button)
    const staffPhone = tenant
      ? null
      : (((await db.rpc("tenant_contacts", { p_owner_id: inv.owner_id }).eq("id", inv.tenant_id).maybeSingle()).data as { phone?: string } | null)?.phone ?? null);
    const building = room
      ? await maybeOne<Building>(db.from("buildings").select("*").eq("id", room.building_id).maybeSingle(), "tòa nhà")
      : null;
    return {
      ...inv,
      items: items.map((i) => ({
        ...i,
        quantity: num(i.quantity),
        unit_price_amount: num(i.unit_price_amount),
        amount: num(i.amount),
      })),
      payments: payments.map((p) => ({ ...p, amount: num(p.amount) })),
      tenantPhone: tenant?.phone ?? staffPhone ?? "",
      buildingName: building?.name ?? "",
      bankAccount: bank,
      paymentDueDays: contract ? num(contract.payment_due_days) : null,
    };
  }

  async function buildPaymentItems(ownerId: string | null, payments: Payment[]): Promise<PaymentListItem[]> {
    if (payments.length === 0) return [];
    const invoiceIds = [...new Set(payments.map((p) => p.invoice_id))];
    const invoices = await manyAllIn<Pick<Invoice, "id" | "invoice_no" | "room_id" | "tenant_id">>(
      invoiceIds,
      (chunk) => db.from("invoices").select("id, invoice_no, room_id, tenant_id").in("id", chunk).order("id"),
      "hóa đơn",
    );
    const iMap = byId(invoices);
    const [rooms, tenants] = ownerId ? await Promise.all([loadRooms(ownerId), loadTenantsLite(ownerId)]) : [[], []];
    const rMap = byId(rooms as Room[]);
    const tMap = byId(tenants as Array<Pick<Tenant, "id" | "full_name" | "phone" | "user_id">>);
    return payments.map((p) => {
      const inv = iMap.get(p.invoice_id);
      return {
        ...p,
        amount: num(p.amount),
        invoiceNo: inv?.invoice_no ?? "",
        roomCode: inv ? (rMap.get(inv.room_id)?.code ?? "") : "",
        tenantName: inv ? (tMap.get(inv.tenant_id)?.full_name ?? "") : "",
      };
    });
  }

  async function buildMaintenanceItems(ownerId: string, requests: MaintenanceRequest[]): Promise<MaintenanceListItem[]> {
    if (requests.length === 0) return [];
    const [rooms, properties, tenants, employees] = await Promise.all([
      loadRooms(ownerId),
      loadProperties(ownerId),
      loadTenantsLite(ownerId),
      manyAll<Pick<Employee, "id" | "full_name">>(() => db.from("employees").select("id, full_name").eq("owner_id", ownerId).order("id"), "nhân viên"),
    ]);
    const rMap = byId(rooms);
    const pMap = byId(properties);
    const tMap = byId(tenants);
    const eMap = byId(employees);
    // STAFF read only their own employee row: ask for the names on the repairs they can see (older database → no names)
    if (requests.some((m) => m.assigned_employee_id && !eMap.has(m.assigned_employee_id))) {
      const { data } = await db.rpc("repair_assignees", { p_owner_id: ownerId });
      for (const e of (data ?? []) as Array<Pick<Employee, "id" | "full_name">>) if (!eMap.has(e.id)) eMap.set(e.id, e);
    }
    return requests.map((m) => {
      const room = rMap.get(m.room_id);
      return {
        ...m,
        cost_amount: m.cost_amount === null ? null : num(m.cost_amount),
        roomCode: room?.code ?? "",
        propertyName: room ? (pMap.get(room.property_id)?.name ?? "") : "",
        tenantName: m.tenant_id ? (tMap.get(m.tenant_id)?.full_name ?? null) : null,
        assigneeName: m.assigned_employee_id ? (eMap.get(m.assigned_employee_id)?.full_name ?? null) : null,
      };
    });
  }

  async function revenueSeries(ownerId: string, months: number): Promise<RevenuePoint[]> {
    const current = periodOf();
    const start = addMonthsToPeriod(current, -(months - 1));
    const [invoices, payments] = await Promise.all([
      manyAll<Pick<Invoice, "period" | "total_amount" | "status">>(
        () => db.from("invoices").select("period, total_amount, status").eq("owner_id", ownerId).gte("period", start).not("status", "in", "(void,draft)").order("id"),
        "doanh thu", // "phát sinh" = invoices sent to renters: drafts are not owed yet
      ),
      manyAll<Pick<Payment, "amount" | "paid_at">>(
        () => db.from("payments").select("amount, paid_at").eq("owner_id", ownerId).eq("status", "confirmed").gte("paid_at", vnDayStart(start)).order("id"),
        "thanh toán",
      ),
    ]);
    const invoiced = new Map<string, number>();
    for (const i of invoices) invoiced.set(i.period, (invoiced.get(i.period) ?? 0) + num(i.total_amount));
    const collected = new Map<string, number>();
    for (const p of payments) {
      const k = periodOfTimestamp(p.paid_at);
      collected.set(k, (collected.get(k) ?? 0) + num(p.amount));
    }
    return Array.from({ length: months }, (_, i) => {
      const period = addMonthsToPeriod(start, i);
      return { period, invoicedAmount: invoiced.get(period) ?? 0, collectedAmount: collected.get(period) ?? 0 };
    });
  }

  // ── tenant (renter) scope helpers ───────────────────────────────────────
  async function myTenantRows(userId: string): Promise<Tenant[]> {
    return manyAll<Tenant>(() => db.from("tenants").select("*").eq("user_id", userId).order("id"), "hồ sơ người thuê");
  }
  type MyContracts = { tenants: Tenant[]; contracts: RentalContract[]; leftAt: Map<string, string | null> };
  /** Contracts I live under now come first, then the ended ones (or those I moved out of), newest first. */
  async function myContracts(userId: string): Promise<MyContracts> {
    const tenants = await myTenantRows(userId);
    const leftAt: MyContracts["leftAt"] = new Map();
    if (tenants.length === 0) return { tenants, contracts: [], leftAt };
    const links = await manyAllIn<ContractTenant>(
      tenants.map((t) => t.id),
      (chunk) => db.from("contract_tenants").select("*").in("tenant_id", chunk).order("contract_id").order("tenant_id"),
      "hợp đồng",
    );
    if (links.length === 0) return { tenants, contracts: [], leftAt };
    for (const l of links) if (!leftAt.has(l.contract_id) || !l.left_at) leftAt.set(l.contract_id, l.left_at ?? null);
    const contracts = (
      await manyAllIn<RentalContract>(
        links.map((l) => l.contract_id),
        (chunk) => db.from("rental_contracts").select("*").in("id", chunk).order("id"),
        "hợp đồng",
      )
    ).sort((a, b) => Number(livesIn(b, leftAt)) - Number(livesIn(a, leftAt)) || b.start_date.localeCompare(a.start_date) || a.id.localeCompare(b.id));
    return { tenants, contracts, leftAt };
  }
  const livesIn = (c: RentalContract, leftAt: MyContracts["leftAt"]) => c.status === "active" && !leftAt.get(c.id);
  /**
   * The renter's own readings, newest first. In the month of a move the database cuts the row to this renter's share
   * (my_utility_readings, 20270108000100); before that migration: whole months of their stay, straight from the table.
   */
  async function myReadings({ contracts, leftAt }: MyContracts): Promise<UtilityReading[]> {
    if (contracts.length === 0) return [];
    const rows = await manyAll<UtilityReading>(() => db.rpc("my_utility_readings").order("id"), "chỉ số").catch((e: unknown) => {
      if (!(e instanceof DataSourceError && isSchemaMissing((e.cause ?? { code: e.code }) as { code?: string }))) throw e;
      return manyAllIn<UtilityReading>(
        contracts.map((c) => c.room_id),
        (chunk) => db.from("utility_readings").select("*").in("room_id", chunk).order("id"),
        "chỉ số",
      );
    });
    return rows
      .filter((r) => contracts.some((c) => c.room_id === r.room_id && r.period >= monthOf(c.start_date) && (livesIn(c, leftAt) || r.period <= (leftAt.get(c.id) ?? c.end_date))))
      .map(normReading)
      .sort((a, b) => b.period.localeCompare(a.period) || a.id.localeCompare(b.id));
  }
  type RoomNames = { room_id: string; room_code: string; property_name: string; building_name: string; floor_name: string | null };
  /** Names of rooms on ended contracts: their live rows are closed to a former renter (20261231000200; without it → blank). */
  async function myRoomNames(): Promise<Map<string, RoomNames>> {
    const { data } = await db.rpc("my_contract_rooms");
    return new Map(((data ?? []) as RoomNames[]).map((r) => [r.room_id, r]));
  }
  /** Room / contract / invoice items for a renter, built from rows the renter may read (no owner-wide lists). */
  async function tenantRoomItem(contract: RentalContract, tenantName: string): Promise<RoomListItem | null> {
    const room = await maybeOne<Room>(db.from("rooms").select("*").eq("id", contract.room_id).maybeSingle(), "phòng");
    if (!room) return null;
    const [property, building, floor, links, invoices] = await Promise.all([
      maybeOne<Property>(db.from("properties").select("*").eq("id", room.property_id).maybeSingle(), "khu trọ"),
      maybeOne<Building>(db.from("buildings").select("*").eq("id", room.building_id).maybeSingle(), "tòa nhà"),
      room.floor_id ? maybeOne<Floor>(db.from("floors").select("*").eq("id", room.floor_id).maybeSingle(), "tầng") : null,
      many<ContractTenant>(db.from("contract_tenants").select("*").eq("contract_id", contract.id).is("left_at", null), "người ở cùng"),
      many<Invoice>(db.from("invoices").select("*").eq("contract_id", contract.id).in("status", [...OPEN_INVOICE_STATUSES]), "hóa đơn"),
    ]);
    return {
      ...room,
      area_m2: room.area_m2 === null ? null : num(room.area_m2),
      base_rent_amount: num(room.base_rent_amount),
      deposit_amount: num(room.deposit_amount),
      propertyName: property?.name ?? "",
      buildingName: building?.name ?? "",
      floorName: floor?.name ?? null,
      currentTenantName: tenantName,
      occupantCount: links.length,
      activeContractId: contract.status === "active" ? contract.id : null,
      contractEndDate: contract.end_date,
      outstandingAmount: invoices.map(normInvoice).reduce((s, i) => s + outstandingOf(i), 0),
    };
  }
  async function tenantContractItem(contract: RentalContract, { tenants, leftAt }: MyContracts): Promise<TenantContract> {
    const room = await tenantRoomItem(contract, "");
    const names = room ? undefined : (await myRoomNames()).get(contract.room_id);
    const primary = tenants.find((t) => t.id === contract.primary_tenant_id);
    return {
      ...contract,
      rent_amount: num(contract.rent_amount),
      deposit_amount: num(contract.deposit_amount),
      roomCode: room?.code ?? names?.room_code ?? "",
      propertyName: room?.propertyName ?? names?.property_name ?? "",
      buildingName: room?.buildingName ?? names?.building_name ?? "",
      leftAt: leftAt.get(contract.id) ?? null,
      primaryTenantName: primary?.full_name ?? "",
      primaryTenantPhone: primary?.phone ?? "",
      occupantCount: room?.occupantCount ?? 0,
      daysUntilEnd: daysBetween(todayVN(), contract.end_date),
    };
  }
  async function tenantInvoiceItems(invoices: Invoice[], tenants: Tenant[]): Promise<InvoiceListItem[]> {
    if (invoices.length === 0) return [];
    const roomIds = [...new Set(invoices.map((i) => i.room_id))];
    const rooms = await manyAllIn<Room>(roomIds, (chunk) => db.from("rooms").select("*").in("id", chunk).order("id"), "phòng");
    const props = await manyAllIn<Property>(
      rooms.map((r) => r.property_id),
      (chunk) => db.from("properties").select("*").in("id", chunk).order("id"),
      "khu trọ",
    );
    const rMap = byId(rooms);
    const pMap = byId(props);
    const tMap = byId(tenants);
    const names = rooms.length < roomIds.length ? await myRoomNames() : new Map<string, RoomNames>();
    return invoices.map((raw) => {
      const inv = normInvoice(raw);
      const room = rMap.get(inv.room_id);
      return {
        ...inv,
        roomCode: room?.code ?? names.get(inv.room_id)?.room_code ?? "",
        propertyName: (room ? pMap.get(room.property_id)?.name : names.get(inv.room_id)?.property_name) ?? "",
        tenantName: tMap.get(inv.tenant_id)?.full_name ?? "",
        outstandingAmount: outstandingOf(inv),
      };
    });
  }

  // ── implementation ─────────────────────────────────────────────────────
  const ds: SmartHostDataSource = {
    mode: "supabase",

    async getOwnerOverview(ownerId: string): Promise<OwnerOverview> {
      const today = todayVN();
      const [rooms, openInvoices, expiring, openMaintenance, revenue, allContracts, recentPayments, recentMaintenance] =
        await Promise.all([
          loadRoomsInUse(ownerId),
          loadOpenInvoices(ownerId),
          countOf(
            db.from("rental_contracts").select("id", { count: "exact", head: true })
              // ends within 30 days — not already past (those show as "Hết hạn", same rule as the contracts page)
              .eq("owner_id", ownerId).eq("status", "active").gte("end_date", today).lte("end_date", addDays(today, 30)),
            "hợp đồng sắp hết hạn",
          ),
          countOf(
            db.from("maintenance_requests").select("id", { count: "exact", head: true })
              .eq("owner_id", ownerId).in("status", [...OPEN_MAINTENANCE_STATUSES]),
            "yêu cầu sửa chữa",
          ),
          revenueSeries(ownerId, 6),
          manyAll<Pick<RentalContract, "room_id" | "start_date" | "end_date" | "status">>(
            () => db.from("rental_contracts").select("room_id, start_date, end_date, status").eq("owner_id", ownerId).neq("status", "draft").order("id"),
            "hợp đồng",
          ),
          many<Payment>(
            db.from("payments").select("*").eq("owner_id", ownerId).eq("status", "confirmed").order("paid_at", { ascending: false }).limit(8),
            "thanh toán gần đây",
          ),
          many<MaintenanceRequest>(
            db.from("maintenance_requests").select("*").eq("owner_id", ownerId).order("updated_at", { ascending: false }).limit(8),
            "sửa chữa gần đây",
          ),
        ]);

      const occupied = rooms.filter((r) => r.status === "occupied").length;
      const cur = revenue.at(-1)?.collectedAmount ?? 0;
      const prev = revenue.at(-2)?.collectedAmount ?? 0;

      // occupancy per month from contract history: rooms with a contract overlapping the month
      const inUseIds = new Set(rooms.map((r) => r.id)); // archived rooms leave numerator and denominator alike
      const occupancySeries: OccupancyPoint[] = revenue.map(({ period }) => {
        const monthEnd = addDays(addMonthsToPeriod(period, 1), -1);
        const occupiedRooms = new Set(
          allContracts.filter((c) => inUseIds.has(c.room_id) && c.start_date <= monthEnd && c.end_date >= period).map((c) => c.room_id),
        );
        return { period, occupancyRate: rooms.length ? Math.min(1, occupiedRooms.size / rooms.length) : 0 };
      });

      const [paymentItems, maintenanceItems] = await Promise.all([
        buildPaymentItems(ownerId, recentPayments),
        buildMaintenanceItems(ownerId, recentMaintenance),
      ]);
      const activity: ActivityItem[] = [
        ...paymentItems.map((p) => ({
          id: `pay-${p.id}`,
          type: "payment_received" as const,
          title: `Phòng ${p.roomCode} đã thanh toán`,
          description: `${p.tenantName} · ${p.invoiceNo}`,
          occurredAt: p.paid_at,
          amount: p.amount,
        })),
        ...maintenanceItems.map((m) => {
          const resolved = m.status === "resolved" || m.status === "closed";
          return {
            id: `mnt-${m.id}`,
            type: resolved ? ("maintenance_resolved" as const) : ("maintenance_reported" as const),
            title: resolved ? `Đã xử lý: ${m.title}` : `Yêu cầu sửa chữa: ${m.title}`,
            description: `Phòng ${m.roomCode} · ${m.propertyName}`,
            occurredAt: resolved && m.resolved_at ? m.resolved_at : m.created_at,
          };
        }),
      ]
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
        // same rule as the badge on every invoice (due date passed, even before the nightly job ran)
        overdueInvoices: openInvoices.filter((i) => displayInvoiceStatus(i).status === "overdue").length,
        expiringContracts: expiring,
        openMaintenance,
        revenueSeries: revenue,
        occupancySeries,
        recentActivity: activity,
      };
    },

    async listProperties(ownerId) {
      const [properties, buildings, rooms] = await Promise.all([
        loadProperties(ownerId),
        loadBuildings(ownerId),
        loadRoomsInUse(ownerId),
      ]);
      const bByProp = groupBy(buildings, (b) => b.property_id);
      const rByProp = groupBy(rooms, (r) => r.property_id);
      return properties.map<PropertyWithStats>((p) => ({
        ...p,
        buildingCount: bByProp.get(p.id)?.length ?? 0,
        roomCount: rByProp.get(p.id)?.length ?? 0,
        occupiedCount: (rByProp.get(p.id) ?? []).filter((r) => r.status === "occupied").length,
      }));
    },

    async listBuildings(ownerId, filters) {
      const buildingsQuery = () => {
        let q = db.from("buildings").select("*").eq("owner_id", ownerId);
        if (filters?.propertyId) q = q.eq("property_id", filters.propertyId);
        return q.order("code").order("id");
      };
      const [buildings, properties, floors, rooms] = await Promise.all([
        manyAll<Building>(buildingsQuery, "tòa nhà"),
        loadProperties(ownerId),
        loadFloors(ownerId),
        loadRoomsInUse(ownerId),
      ]);
      const pMap = byId(properties);
      const fByB = groupBy(floors, (f) => f.building_id);
      const rByB = groupBy(rooms, (r) => r.building_id);
      return buildings.map<BuildingWithStats>((b) => ({
        ...b,
        propertyName: pMap.get(b.property_id)?.name ?? "",
        roomCount: rByB.get(b.id)?.length ?? 0,
        occupiedCount: (rByB.get(b.id) ?? []).filter((r) => r.status === "occupied").length,
        floors: (fByB.get(b.id) ?? []).sort((x, y) => x.level - y.level),
      }));
    },

    async listRooms(ownerId, filters?: RoomFilters) {
      const roomsQuery = () => {
        let q = db.from("rooms").select("*").eq("owner_id", ownerId);
        if (filters?.propertyId) q = q.eq("property_id", filters.propertyId);
        if (filters?.buildingId) q = q.eq("building_id", filters.buildingId);
        if (filters?.status) q = q.eq("status", filters.status);
        return q.order("code").order("id");
      };
      const rows = (await manyAll<Room>(roomsQuery, "phòng")).filter((r) => (filters?.archived ? !inUse(r) : inUse(r)));
      const items = await buildRoomItems(ownerId, rows);
      if (!filters?.search) return items;
      const needle = searchKey(filters.search);
      return items.filter((r) => searchKey(`${r.code} ${r.currentTenantName ?? ""} ${r.buildingName}`).includes(needle));
    },

    async listRoomEquipment(ownerId) {
      const rows = await manyAll<RoomEquipmentItem>(
        () => db.from("room_assets").select("id, room_id, name, category, quantity, condition").eq("owner_id", ownerId).order("sort_order").order("id"),
        "thiết bị phòng",
      ).catch((e: unknown) => {
        if (e instanceof DataSourceError && isSchemaMissing((e.cause ?? { code: e.code }) as { code?: string })) return [];
        throw e;
      });
      return rows.map(({ room_id, name, category, quantity, condition }) => ({ room_id, name, category, quantity: num(quantity), condition }));
    },

    async getRoom(ownerId, roomId): Promise<RoomDetail | null> {
      const room = await maybeOne<Room>(db.from("rooms").select("*").eq("owner_id", ownerId).eq("id", roomId).maybeSingle(), "phòng");
      if (!room) return null;
      const [[item], roomServices, services, readings, invoices, assetsRes] = await Promise.all([
        buildRoomItems(ownerId, [room]),
        many<RoomService>(db.from("room_services").select("*").eq("room_id", roomId).eq("is_active", true), "dịch vụ phòng"),
        manyAll<Service>(() => db.from("services").select("*").eq("owner_id", ownerId).order("id"), "dịch vụ"),
        many<UtilityReading>(db.from("utility_readings").select("*").eq("room_id", roomId).order("period", { ascending: false }).limit(6), "chỉ số"),
        many<Invoice>(db.from("invoices").select("*").eq("room_id", roomId).order("period", { ascending: false }).limit(6), "hóa đơn"),
        // room_assets (20261224000100) may not exist yet on this database — an empty list + flag, never a page error
        db.from("room_assets").select("*").eq("owner_id", ownerId).eq("room_id", roomId).order("sort_order").order("created_at"),
      ]);
      if (!item) return null;
      if (assetsRes.error && !isSchemaMissing(assetsRes.error)) throw new DataSourceError("thiết bị phòng", assetsRes.error);
      const sMap = byId(services);
      const contract = item.activeContractId
        ? await maybeOne<RentalContract>(db.from("rental_contracts").select("*").eq("id", item.activeContractId).maybeSingle(), "hợp đồng")
        : null;
      const [contractItem] = contract ? await buildContractItems(ownerId, [contract]) : [];
      return {
        ...item,
        services: roomServices.flatMap((rs) => {
          const service = sMap.get(rs.service_id);
          return service
            ? [
                {
                  service,
                  unitPriceAmount: num(rs.unit_price_amount ?? service.unit_price_amount),
                  ownPriceAmount: rs.unit_price_amount === null ? null : num(rs.unit_price_amount),
                  quantity: num(rs.quantity),
                },
              ]
            : [];
        }),
        activeContract: contractItem ?? null,
        recentInvoices: await buildInvoiceItems(ownerId, invoices),
        recentReadings: readings.map(normReading),
        assets: ((assetsRes.data ?? []) as RoomAsset[]).map((a) => ({
          ...a,
          quantity: num(a.quantity),
          compensation_amount: num(a.compensation_amount),
          sort_order: num(a.sort_order),
        })),
        assetsAvailable: !assetsRes.error,
      };
    },

    async listTenants(ownerId, filters?: { search?: string; status?: TenantStatus }) {
      const tenantsQuery = () => {
        let q = db.from("tenants").select("*").eq("owner_id", ownerId);
        if (filters?.status) q = q.eq("status", filters.status);
        return q.order("full_name").order("id");
      };
      const [fullRows, contacts, links, contracts, rooms, properties, openInvoices, invitations] = await Promise.all([
        manyAll<Tenant>(tenantsQuery, "người thuê"),
        loadTenantsLite(ownerId),
        loadContractTenants(ownerId),
        loadActiveContracts(ownerId),
        loadRooms(ownerId),
        loadProperties(ownerId),
        loadOpenInvoices(ownerId),
        // RLS: OWNER/MANAGER only — STAFF simply gets no rows (shown as "not invited")
        manyAll<Pick<TenantInvitation, "id" | "tenant_id" | "email">>(
          () =>
            db
              .from("tenant_invitations")
              .select("id, tenant_id, email")
              .eq("owner_id", ownerId)
              .eq("status", "pending")
              .gt("expires_at", new Date().toISOString())
              .order("id"),
          "lời mời",
        ),
      ]);
      // STAFF gets no (or only their own) full row: the rest of the list is name + phone, personal fields stay empty
      const known = new Set(fullRows.map((t) => t.id));
      const nameOnly = contacts.filter((t) => !known.has(t.id) && (!filters?.status || t.status === filters.status)).map(contactOnly);
      const tenants = nameOnly.length
        ? [...fullRows, ...nameOnly].sort((a, b) => a.full_name.localeCompare(b.full_name, "vi") || a.id.localeCompare(b.id))
        : fullRows;
      const inviteByTenant = new Map(invitations.map((i) => [i.tenant_id, i.email]));
      const cMap = byId(contracts);
      const rMap = byId(rooms);
      const pMap = byId(properties);
      const activeLinkByTenant = new Map(
        links.filter((l) => !l.left_at && cMap.has(l.contract_id)).map((l) => [l.tenant_id, l.contract_id]),
      );
      const owed = groupBy(openInvoices, (i) => i.tenant_id);
      const needle = filters?.search ? searchKey(filters.search) : null;
      return tenants
        .filter((t) => !needle || searchKey(`${t.full_name} ${t.phone}`).includes(needle))
        .map<TenantListItem>((t) => {
          const contractId = activeLinkByTenant.get(t.id) ?? null;
          const room = contractId ? rMap.get(cMap.get(contractId)?.room_id ?? "") : undefined;
          return {
            ...t,
            roomCode: room?.code ?? null,
            propertyName: room ? (pMap.get(room.property_id)?.name ?? null) : null,
            activeContractId: contractId,
            outstandingAmount: (owed.get(t.id) ?? []).reduce((s, i) => s + outstandingOf(i), 0),
            pendingInvitationEmail: t.user_id ? null : (inviteByTenant.get(t.id) ?? null),
          };
        });
    },

    async listContracts(ownerId, filters?: { status?: ContractStatus }) {
      const contractsQuery = () => {
        let q = db.from("rental_contracts").select("*").eq("owner_id", ownerId);
        if (filters?.status) q = q.eq("status", filters.status);
        return q.order("id");
      };
      const items = await buildContractItems(ownerId, await manyAll<RentalContract>(contractsQuery, "hợp đồng"));
      return items.sort((a, b) => a.daysUntilEnd - b.daysUntilEnd);
    },

    async listLatestReadingsBefore(ownerId, period, monthsBack = 12) {
      const rows = await manyAll<UtilityReading>(
        () =>
          db.from("utility_readings").select("*").eq("owner_id", ownerId)
            .gte("period", addMonthsToPeriod(period, -monthsBack)).lte("period", addMonthsToPeriod(period, -1))
            .order("id"),
        "chỉ số các tháng trước",
      );
      const latest = latestPerMeter(rows.map(normReading));
      // a renter who moved out after the last reading left the meter higher: the next one starts from there
      const handovers = await loadHandovers(db, ownerId, addMonthsToPeriod(period, -monthsBack), addDays(addMonthsToPeriod(period, 1), -1));
      const before = handovers.filter((h) => h.read_on < period);
      const out = latest.map((r) => ({ ...r, current_value: baselineAfterMoveOut(r, before) }));
      // a meter never read before starts from the first value on a move-in / move-out report, this month's included
      const known = new Set(latest.map((r) => `${r.room_id}:${r.utility_type}`));
      for (const h of [...handovers].sort((a, b) => a.read_on.localeCompare(b.read_on) || a.created_at.localeCompare(b.created_at))) {
        const key = `${h.room_id}:${h.utility_type}`;
        if (known.has(key)) continue;
        known.add(key);
        const value = Number(h.reading_value);
        out.push({
          id: h.id, owner_id: h.owner_id, room_id: h.room_id, utility_type: h.utility_type, period: addMonthsToPeriod(period, -1),
          previous_value: value, current_value: value, meter_reset: false, photo_path: null, source: "manual", ocr_confidence: null,
          recorded_by: h.recorded_by, confirmed_by: h.recorded_by, confirmed_at: h.created_at, created_at: h.created_at, updated_at: h.created_at,
        });
      }
      return out;
    },

    async listReadingsBetween(ownerId, from, to) {
      const rows = await manyAll<UtilityReading>(
        () => db.from("utility_readings").select("*").eq("owner_id", ownerId).gte("period", from).lte("period", to).order("id"),
        "lịch sử chỉ số",
      );
      return rows.map(normReading);
    },

    async listUtilityReadings(ownerId, filters: { period: string; utilityType?: UtilityType }) {
      const readingsQuery = () => {
        let q = db.from("utility_readings").select("*").eq("owner_id", ownerId).eq("period", filters.period);
        if (filters.utilityType) q = q.eq("utility_type", filters.utilityType);
        return q.order("id");
      };
      const [readings, rooms, buildings] = await Promise.all([
        manyAll<UtilityReading>(readingsQuery, "chỉ số"),
        loadRooms(ownerId),
        loadBuildings(ownerId),
      ]);
      const rMap = byId(rooms);
      const bMap = byId(buildings);
      return readings
        .map(normReading)
        .map<UtilityReadingListItem>((r) => {
          const room = rMap.get(r.room_id);
          return {
            ...r,
            roomCode: room?.code ?? "",
            buildingName: room ? (bMap.get(room.building_id)?.name ?? "") : "",
            consumption: safeConsumption(r),
          };
        })
        .sort((a, b) => a.roomCode.localeCompare(b.roomCode));
    },

    async listInvoices(ownerId, filters?: InvoiceFilters) {
      const invoicesQuery = () => {
        let q = db.from("invoices").select("*").eq("owner_id", ownerId);
        if (filters?.status) q = q.eq("status", filters.status);
        if (filters?.period) q = q.eq("period", filters.period);
        return q.order("period", { ascending: false }).order("id");
      };
      const items = await buildInvoiceItems(ownerId, await manyAll<Invoice>(invoicesQuery, "hóa đơn"));
      const needle = filters?.search ? searchKey(filters.search) : null;
      return items
        .filter((i) => !needle || searchKey(`${i.invoice_no} ${i.roomCode} ${i.tenantName} ${i.payment_code}`).includes(needle))
        .sort((a, b) => b.period.localeCompare(a.period) || a.roomCode.localeCompare(b.roomCode));
    },

    async getInvoice(ownerId, invoiceId) {
      const inv = await maybeOne<Invoice>(
        db.from("invoices").select("*").eq("owner_id", ownerId).eq("id", invoiceId).maybeSingle(),
        "hóa đơn",
      );
      if (!inv) return null;
      const [item] = await buildInvoiceItems(ownerId, [inv]);
      return item ? buildInvoiceDetail(item) : null;
    },

    async listPayments(ownerId, filters?: { from?: string; to?: string }) {
      const paymentsQuery = () => {
        let q = db.from("payments").select("*").eq("owner_id", ownerId);
        if (filters?.from) q = q.gte("paid_at", vnDayStart(filters.from));
        if (filters?.to) q = q.lt("paid_at", vnDayStart(addDays(filters.to, 1)));
        return q.order("paid_at", { ascending: false }).order("id");
      };
      return buildPaymentItems(ownerId, await manyAll<Payment>(paymentsQuery, "thanh toán"));
    },

    async listMaintenanceRequests(ownerId, filters?: { status?: MaintenanceStatus }) {
      const maintenanceQuery = () => {
        let q = db.from("maintenance_requests").select("*").eq("owner_id", ownerId);
        if (filters?.status) q = q.eq("status", filters.status);
        return q.order("created_at", { ascending: false }).order("id");
      };
      return buildMaintenanceItems(ownerId, await manyAll<MaintenanceRequest>(maintenanceQuery, "yêu cầu sửa chữa"));
    },

    async listEmployees(ownerId) {
      const [employees, assignments, properties, buildings] = await Promise.all([
        manyAll<Employee>(() => db.from("employees").select("*").eq("owner_id", ownerId).order("full_name").order("id"), "nhân viên"),
        manyAll<EmployeeAssignment>(() => db.from("employee_assignments").select("*").eq("owner_id", ownerId).order("id"), "phân công"),
        loadProperties(ownerId),
        loadBuildings(ownerId),
      ]);
      const pMap = byId(properties);
      const bMap = byId(buildings);
      const aByE = groupBy(assignments, (a) => a.employee_id);
      return employees.map<EmployeeListItem>((e) => ({
        ...e,
        assignments: (aByE.get(e.id) ?? []).map((a) => ({
          propertyId: a.property_id,
          propertyName: pMap.get(a.property_id)?.name ?? "",
          buildingName: a.building_id ? (bMap.get(a.building_id)?.name ?? null) : null,
        })),
      }));
    },

    async listOwnerActivity(ownerId, filters): Promise<OwnerActivityPage> {
      const PAGE = 100;
      let query = db
        .from("audit_logs")
        .select("id, actor_id, action, entity_type, entity_id, before, after, created_at")
        .eq("owner_id", ownerId)
        .in("entity_type", [...ACTIVITY_ENTITIES])
        .order("id", { ascending: false })
        .limit(PAGE);
      if (filters?.actorId) query = query.eq("actor_id", filters.actorId);
      if (filters?.before) query = query.lt("id", filters.before);
      const logs = await many<Pick<AuditLog, "id" | "actor_id" | "action" | "entity_type" | "entity_id" | "before" | "after" | "created_at">>(query, "nhật ký");
      if (logs.length === 0) return { items: [], nextBefore: null };
      const idsOf = (key: string) => logs.map((l) => (l.after as Record<string, unknown> | null)?.[key]).filter((x): x is string => typeof x === "string");
      const contractIds = logs.filter((l) => l.entity_type === "rental_contracts" && l.entity_id).map((l) => l.entity_id as string);
      const actorIds = [...new Set(logs.map((l) => l.actor_id).filter((x): x is string => !!x))];
      const [rooms, invoices, contracts, employees, tenants, me] = await Promise.all([
        manyAll<Pick<Room, "id" | "code">>(() => db.from("rooms").select("id, code").eq("owner_id", ownerId).order("id"), "phòng"),
        manyAllIn<Pick<Invoice, "id" | "invoice_no" | "room_id">>(
          [...new Set(idsOf("invoice_id"))],
          (chunk) => db.from("invoices").select("id, invoice_no, room_id").in("id", chunk).order("id"),
          "hóa đơn",
        ),
        manyAllIn<Pick<RentalContract, "id" | "room_id">>([...new Set(contractIds)], (chunk) => db.from("rental_contracts").select("id, room_id").in("id", chunk).order("id"), "hợp đồng"),
        manyAll<Pick<Employee, "id" | "user_id" | "full_name">>(() => db.from("employees").select("id, user_id, full_name").eq("owner_id", ownerId).order("id"), "nhân viên"),
        manyAllIn<Pick<Tenant, "id" | "user_id" | "full_name">>(
          actorIds,
          (chunk) => db.from("tenants").select("id, user_id, full_name").eq("owner_id", ownerId).in("user_id", chunk).order("id"),
          "người thuê",
        ),
        manyAllIn<Pick<Profile, "id" | "full_name">>([ownerId], (chunk) => db.from("profiles").select("id, full_name").in("id", chunk).order("id"), "hồ sơ"),
      ]);
      const names = new Map<string, string>();
      for (const p of [...tenants, ...employees]) if (p.user_id) names.set(p.user_id, p.full_name);
      for (const p of me) names.set(p.id, p.full_name);
      const [rMap, iMap, cMap, eMap] = [byId(rooms), byId(invoices), byId(contracts), byId(employees)];
      const look = {
        room: (id: string) => rMap.get(id)?.code,
        invoice: (id: string) => {
          const inv = iMap.get(id);
          return inv ? { no: inv.invoice_no, roomId: inv.room_id } : undefined;
        },
        employee: (id: string) => eMap.get(id)?.full_name,
        contractRoom: (id: string) => cMap.get(id)?.room_id,
      };
      const items = logs.flatMap((l) => {
        const text = describeActivity(l, look);
        const byHomi = l.action.startsWith("account.") || l.action.startsWith("subscription.");
        const actorName = !l.actor_id ? "Tự động" : byHomi ? "Quản trị Homi" : (names.get(l.actor_id) ?? "Người khác");
        return text ? [{ id: l.id, at: l.created_at, text, actorId: l.actor_id, actorName }] : [];
      });
      return { items, nextBefore: logs.length === PAGE ? logs[logs.length - 1]!.id : null };
    },

    async listServices(ownerId) {
      const rows = await manyAll<Service>(() => db.from("services").select("*").eq("owner_id", ownerId).order("name").order("id"), "dịch vụ");
      return rows.map((s) => ({ ...s, unit_price_amount: num(s.unit_price_amount) }));
    },

    async listBankAccounts(ownerId) {
      return manyAll<BankAccount>(
        () => db.from("bank_accounts").select("*").eq("owner_id", ownerId).order("is_default", { ascending: false }).order("id"),
        "tài khoản ngân hàng",
      );
    },

    async listExpenses(ownerId, { from, to }) {
      const [typed, repairs, rooms, properties] = await Promise.all([
        manyAll<Expense>(
          () => db.from("expenses").select("*").eq("owner_id", ownerId).is("voided_at", null).gte("spent_on", from).lte("spent_on", to).order("id"),
          "chi phí",
        ).catch((e: unknown) => {
          if (e instanceof DataSourceError && isSchemaMissing((e.cause ?? { code: e.code }) as { code?: string })) return [];
          throw e;
        }),
        manyAll<MaintenanceRequest>(
          () => db.from("maintenance_requests").select("*").eq("owner_id", ownerId).in("status", ["resolved", "closed"]).gt("cost_amount", 0).order("id"),
          "chi phí sửa chữa",
        ),
        loadRooms(ownerId),
        loadProperties(ownerId),
      ]);
      return expenseItems({ typed, repairs, rooms, properties, from, to });
    },

    async getRevenueReport(ownerId, filters: { months: number }) {
      return revenueSeries(ownerId, Math.min(Math.max(Math.trunc(filters.months), 1), 24));
    },

    async getOwnerSubscription(ownerId): Promise<SubscriptionWithPlan | null> {
      /**
       * Owner + staff questions this VN month (ai_quota_status, migration 20261226000200 — the same count the chat
       * route enforces). Falls back to the RLS-visible count (the caller's own messages) before that migration.
       */
      const aiRequestsThisMonth = async (owner: string, since: string): Promise<number> => {
        const { data, error } = await db.rpc("ai_quota_status", { p_owner_id: owner });
        const used = (data as { used?: unknown } | null)?.used;
        if (!error && typeof used === "number") return used;
        return countOf(
          db.from("ai_messages").select("id", { count: "exact", head: true }).eq("owner_id", owner).eq("role", "user").gte("created_at", since),
          "AI",
        );
      };
      const sub = await maybeOne<Subscription>(
        db.from("subscriptions").select("*").eq("owner_id", ownerId).in("status", ["trialing", "active", "past_due"]).maybeSingle(),
        "gói dịch vụ",
      );
      if (!sub) return null;
      const monthStart = vnDayStart(periodOf());
      const [plan, properties, rooms, employees, aiRequests] = await Promise.all([
        maybeOne<SubscriptionPlan>(db.from("subscription_plans").select("*").eq("id", sub.plan_id).maybeSingle(), "gói"),
        countOf(db.from("properties").select("id", { count: "exact", head: true }).eq("owner_id", ownerId).eq("status", "active"), "khu trọ"),
        loadRoomsInUse(ownerId).then((rs) => rs.length),
        countOf(db.from("employees").select("id", { count: "exact", head: true }).eq("owner_id", ownerId).neq("status", "disabled"), "nhân viên"),
        aiRequestsThisMonth(ownerId, monthStart),
      ]);
      if (!plan) return null;
      return { ...sub, plan, usage: { properties, rooms, employees, aiRequests } };
    },

    async listSubscriptionPlans() {
      const rows = await manyAll<SubscriptionPlan>(
        () => db.from("subscription_plans").select("*").eq("is_active", true).order("sort_order").order("id"),
        "gói dịch vụ",
      );
      return rows.map((p) => ({ ...p, price_monthly_amount: num(p.price_monthly_amount), price_yearly_amount: num(p.price_yearly_amount) }));
    },

    async listNotifications(userId) {
      return many<Notification>(
        db.from("notifications").select("*").eq("recipient_user_id", userId).order("created_at", { ascending: false }).limit(50),
        "thông báo",
      );
    },

    // ── tenant portal ───────────────────────────────────────────────────
    async getTenantHome(userId): Promise<TenantHome | null> {
      const mine = await myContracts(userId);
      const { tenants, contracts, leftAt } = mine;
      const tenant = tenants.find((t) => t.status === "active") ?? tenants[0];
      if (!tenant) return null;
      const active = contracts.find((c) => livesIn(c, leftAt));
      const [room, contractItem, invoices, maintenance, unread] = await Promise.all([
        active ? tenantRoomItem(active, tenant.full_name) : Promise.resolve(null),
        active ? tenantContractItem(active, mine) : Promise.resolve(null),
        ds.listTenantInvoices(userId),
        ds.listTenantMaintenance(userId),
        countOf(
          db.from("notifications").select("id", { count: "exact", head: true }).eq("recipient_user_id", userId).is("read_at", null),
          "thông báo",
        ),
      ]);
      const latestReadings: TenantHome["latestReadings"] = {};
      if (active) {
        const readings = (await myReadings(mine)).filter((r) => r.room_id === active.room_id && r.period >= monthOf(active.start_date));
        const e = readings.find((r) => r.utility_type === "electricity");
        const w = readings.find((r) => r.utility_type === "water");
        if (e) latestReadings.electricity = e;
        if (w) latestReadings.water = w;
      }
      return {
        tenant,
        room,
        contract: contractItem,
        currentInvoice: invoices.find((i) => (OPEN_INVOICE_STATUSES as readonly string[]).includes(i.status)) ?? invoices[0] ?? null,
        outstandingAmount: invoices.reduce((s, i) => s + i.outstandingAmount, 0),
        openMaintenance: maintenance.filter((m) => (OPEN_MAINTENANCE_STATUSES as readonly string[]).includes(m.status)).length,
        unreadNotifications: unread,
        latestReadings,
      };
    },

    async getTenantContract(userId) {
      const mine = await myContracts(userId);
      const c = mine.contracts[0];
      return c ? tenantContractItem(c, mine) : null;
    },

    async listTenantContracts(userId) {
      const mine = await myContracts(userId);
      return Promise.all(mine.contracts.map((c) => tenantContractItem(c, mine)));
    },

    async listTenantInvoices(userId) {
      const { tenants, contracts } = await myContracts(userId);
      if (contracts.length === 0) return [];
      const invoices = (
        await manyAllIn<Invoice>(
          contracts.map((c) => c.id),
          (chunk) => db.from("invoices").select("*").in("contract_id", chunk).neq("status", "draft").order("id"),
          "hóa đơn",
        )
      ).sort((a, b) => b.period.localeCompare(a.period) || a.id.localeCompare(b.id));
      return tenantInvoiceItems(invoices, tenants);
    },

    async getTenantInvoice(userId, invoiceId) {
      const { tenants, contracts } = await myContracts(userId);
      if (contracts.length === 0) return null;
      const inv = await maybeOne<Invoice>(
        db.from("invoices").select("*").eq("id", invoiceId).in("contract_id", contracts.map((c) => c.id)).neq("status", "draft").maybeSingle(),
        "hóa đơn",
      );
      if (!inv) return null;
      const [item] = await tenantInvoiceItems([inv], tenants);
      if (!item) return null;
      const detail = await buildInvoiceDetail(item);
      return detail.buildingName ? detail : { ...detail, buildingName: (await myRoomNames()).get(item.room_id)?.building_name ?? "" };
    },

    async listTenantPayments(userId) {
      const invoices = await ds.listTenantInvoices(userId);
      if (invoices.length === 0) return [];
      const iMap = byId(invoices);
      const payments = (
        await manyAllIn<Payment>(
          invoices.map((i) => i.id),
          (chunk) => db.from("payments").select("*").in("invoice_id", chunk).order("id"),
          "thanh toán",
        )
      ).sort((a, b) => b.paid_at.localeCompare(a.paid_at) || a.id.localeCompare(b.id));
      return payments.map<PaymentListItem>((p) => {
        const inv = iMap.get(p.invoice_id);
        return { ...p, amount: num(p.amount), invoiceNo: inv?.invoice_no ?? "", roomCode: inv?.roomCode ?? "", tenantName: inv?.tenantName ?? "" };
      });
    },

    async listTenantUtilityReadings(userId) {
      return myReadings(await myContracts(userId));
    },

    async listTenantMaintenance(userId) {
      const tenants = await myTenantRows(userId);
      const ids = tenants.map((t) => t.id);
      const filter = ids.length ? `reported_by.eq.${userId},tenant_id.in.(${ids.join(",")})` : `reported_by.eq.${userId}`;
      const requests = await manyAll<MaintenanceRequest>(
        () => db.from("maintenance_requests").select("*").or(filter).order("created_at", { ascending: false }).order("id"),
        "yêu cầu sửa chữa",
      );
      if (requests.length === 0) return [];
      const rooms = await manyAllIn<Room>(
        requests.map((r) => r.room_id),
        (chunk) => db.from("rooms").select("*").in("id", chunk).order("id"),
        "phòng",
      );
      const props = await manyAllIn<Property>(
        rooms.map((r) => r.property_id),
        (chunk) => db.from("properties").select("*").in("id", chunk).order("id"),
        "khu trọ",
      );
      const rMap = byId(rooms);
      const pMap = byId(props);
      const tMap = byId(tenants);
      const names = requests.some((r) => !rMap.has(r.room_id)) ? await myRoomNames() : new Map<string, RoomNames>();
      return requests.map<MaintenanceListItem>((m) => {
        const room = rMap.get(m.room_id);
        return {
          ...m,
          cost_amount: m.cost_amount === null ? null : num(m.cost_amount),
          roomCode: room?.code ?? names.get(m.room_id)?.room_code ?? "",
          propertyName: (room ? pMap.get(room.property_id)?.name : names.get(m.room_id)?.property_name) ?? "",
          tenantName: m.tenant_id ? (tMap.get(m.tenant_id)?.full_name ?? null) : null,
          assigneeName: null, // renters cannot read the employee list
        };
      });
    },

    // ── platform admin (RPCs re-check SUPER_ADMIN) ──────────────────────
    async getPlatformOverview(): Promise<PlatformOverview> {
      const data = await maybeOne<PlatformOverview>(db.rpc("admin_platform_overview"), "tổng quan hệ thống");
      if (!data) throw new Error("Không tải được tổng quan hệ thống.");
      return { ...data, monthGmvAmount: num(data.monthGmvAmount) };
    },

    async listOwners(): Promise<OwnerAccountListItem[]> {
      // set-returning RPCs are capped by db-max-rows too → page them like table reads
      const rows = await manyAll<{
        owner_id: string; full_name: string; email: string | null; phone: string | null; plan_code: string | null;
        verification_status: OwnerAccountListItem["verificationStatus"]; property_count: number; room_count: number; created_at: string;
        locked_at?: string | null; locked_reason?: string | null; plan_id?: string | null; plan_ends_at?: string | null;
      }>(() => db.rpc("admin_list_owners").order("created_at", { ascending: false }).order("owner_id"), "chủ nhà");
      return rows.map((r) => ({
        ownerId: r.owner_id,
        fullName: r.full_name,
        email: r.email,
        phone: r.phone,
        planCode: r.plan_code,
        planId: r.plan_id ?? null,
        planEndsAt: r.plan_ends_at ?? null,
        verificationStatus: r.verification_status,
        propertyCount: num(r.property_count),
        roomCount: num(r.room_count),
        createdAt: r.created_at,
        lockedAt: r.locked_at ?? null,
        lockedReason: r.locked_reason ?? null,
      }));
    },

    async listOwnerVerifications(): Promise<OwnerVerificationListItem[]> {
      const rows = await manyAll<OwnerVerification>(
        () => db.from("owner_verifications").select("*").order("submitted_at", { ascending: false }).order("id"),
        "hồ sơ xác minh",
      );
      if (rows.length === 0) return [];
      const profiles = await manyAllIn<Pick<Profile, "id" | "full_name" | "email">>(
        rows.map((r) => r.owner_id),
        (chunk) => db.from("profiles").select("id, full_name, email").in("id", chunk).order("id"),
        "hồ sơ",
      );
      const pMap = byId(profiles);
      return rows.map((v) => ({ ...v, ownerName: pMap.get(v.owner_id)?.full_name ?? "", ownerEmail: pMap.get(v.owner_id)?.email ?? null }));
    },

    async listPlatformPayments(): Promise<PaymentListItem[]> {
      const payments = await many<Payment>(db.from("payments").select("*").order("paid_at", { ascending: false }).limit(50), "giao dịch");
      if (payments.length === 0) return [];
      const owners = await many<Pick<Profile, "id" | "full_name">>(
        db.from("profiles").select("id, full_name").in("id", [...new Set(payments.map((p) => p.owner_id))]),
        "chủ nhà",
      );
      const oMap = byId(owners);
      // Platform admins do not read renters' invoices/personal data: invoice/room/tenant fields stay empty.
      return payments.map((p) => ({
        ...p,
        amount: num(p.amount),
        invoiceNo: "",
        roomCode: "",
        tenantName: "",
        ownerName: oMap.get(p.owner_id)?.full_name ?? "",
      }));
    },

    async listAuditLogs(filters?: { limit?: number; before?: number; platformOnly?: boolean }): Promise<AuditLogPage> {
      const limit = Math.min(Math.max(filters?.limit ?? 50, 1), 200);
      const rows = await many<{
        id: number; created_at: string; action: string; actor_kind: AuditLogListItem["actorKind"]; actor_name: string | null;
        owner_name: string | null; reason: string | null; plan_code: string | null;
      }>(db.rpc("admin_audit_logs", { p_limit: limit, p_before: filters?.before ?? null, p_platform_only: filters?.platformOnly ?? false }), "nhật ký");
      const items = rows.map((r) => ({
        id: num(r.id), createdAt: r.created_at, action: r.action, actorKind: r.actor_kind, actorName: r.actor_name,
        ownerName: r.owner_name, reason: r.reason, planCode: r.plan_code,
      }));
      return { items, nextBefore: items.length === limit ? items[items.length - 1]!.id : null };
    },

    async listEmployeeAccounts(): Promise<EmployeeAccountListItem[]> {
      const rows = await manyAll<{
        employee_id: string; full_name: string; email: string | null; role: Employee["role"]; status: Employee["status"];
        owner_name: string; property_count: number; created_at: string;
      }>(() => db.rpc("admin_list_employees").order("created_at", { ascending: false }).order("employee_id"), "nhân viên");
      return rows.map((r) => ({
        id: r.employee_id, fullName: r.full_name, email: r.email, role: r.role, status: r.status,
        ownerName: r.owner_name, propertyCount: num(r.property_count), createdAt: r.created_at,
      }));
    },

    async getRoleCounts(): Promise<Partial<Record<AppRole, number>>> {
      return (await maybeOne<Partial<Record<AppRole, number>>>(db.rpc("admin_role_counts"), "số tài khoản")) ?? {};
    },

    // ── owner operations ────────────────────────────────────────────────
    async listPaymentMatchQueue(ownerId): Promise<PaymentMatchQueueItem[]> {
      // incoming transfers not applied by the webhook; RLS: OWNER/MANAGER of this owner only
      const events = await many<Pick<PaymentWebhookEvent, "id" | "amount" | "content" | "reference_code" | "transaction_at" | "received_at" | "match_status" | "error" | "account_number">>(
        db
          .from("payment_webhook_events")
          .select("id, amount, content, reference_code, transaction_at, received_at, match_status, error, account_number")
          .eq("owner_id", ownerId)
          .eq("transfer_type", "in")
          .gt("amount", 0)
          .in("match_status", MATCH_QUEUE_STATUSES)
          .order("received_at", { ascending: false })
          .order("id")
          .limit(MATCH_QUEUE_LIMIT),
        "giao dịch ngân hàng",
      );
      // unapplied = bank amount − confirmed payments of the transfer (same rule as match_webhook_event, 20261218000100)
      const applied = await manyAllIn<Pick<Payment, "webhook_event_id" | "invoice_id" | "amount">>(
        events.map((e) => e.id),
        (chunk) => db.from("payments").select("webhook_event_id, invoice_id, amount").eq("owner_id", ownerId).eq("status", "confirmed").in("webhook_event_id", chunk).order("id"),
        "khoản thu",
      );
      const appliedBy = new Map<string, number>();
      for (const p of applied) if (p.webhook_event_id) appliedBy.set(p.webhook_event_id, (appliedBy.get(p.webhook_event_id) ?? 0) + num(p.amount));
      return events
        .map((e) => ({ e, unapplied: Math.max(num(e.amount) - (appliedBy.get(e.id) ?? 0), 0) }))
        .filter(({ unapplied }) => unapplied > 0)
        .map(({ e, unapplied }) => ({
          id: e.id,
          amount: unapplied,
          bankAmount: num(e.amount),
          content: e.content,
          referenceCode: e.reference_code,
          transactionAt: e.transaction_at,
          receivedAt: e.received_at,
          matchStatus: e.match_status,
          reason: e.error,
          accountLast4: e.account_number.slice(-4),
          appliedInvoiceIds: applied.filter((p) => p.webhook_event_id === e.id).map((p) => p.invoice_id),
        }));
    },

    async listUtilityRates(ownerId) {
      const rows = await manyAll<UtilityRate>(
        () => db.from("utility_rates").select("*").eq("owner_id", ownerId).order("effective_from", { ascending: false }).order("id"),
        "bảng giá điện nước",
      );
      return rows.map((r) => ({
        ...r,
        unit_price_amount: r.unit_price_amount === null ? null : num(r.unit_price_amount),
        tiers: r.tiers ? r.tiers.map((t) => ({ from: num(t.from), to: t.to === null ? null : num(t.to), unit_price_amount: num(t.unit_price_amount) })) : null,
      }));
    },

    // renter contract requests + platform admin revenue / plans / monitoring (./portal-admin-reads.ts)
    ...portalAdminReads(db),
  };

  return ds;
}
