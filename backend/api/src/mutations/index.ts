/**
 * Write operations shared by web server actions and the mobile app.
 * Every function: (1) validates input with @smarthost/schemas, (2) writes through a session-bound
 * Supabase client (RLS applies) or a DB function that re-checks permissions, (3) returns ActionResult —
 * never throws to the UI. `ownerId` comes from the server-resolved session, never from user input; it is
 * additionally used as a filter so a forged id can only ever match the caller's own rows.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ActionResult,
  ContractTenant,
  MaintenanceStatus,
  RentalContract,
  Room,
  RoomService,
  RoomStatus,
  Service,
  UtilityRate,
  UtilityReading,
} from "@smarthost/types";
import {
  buildingInputSchema,
  cashPaymentSchema,
  contractInputSchema,
  employeeInviteSchema,
  generateInvoicesSchema,
  issueInvoiceSchema,
  maintenanceRequestInputSchema,
  maintenanceUpdateSchema,
  ownerVerificationSchema,
  propertyInputSchema,
  reviewVerificationSchema,
  roomInputSchema,
  roomQrCreateSchema,
  roomStatusUpdateSchema,
  tenantInputSchema,
  terminateContractSchema,
  utilityReadingInputSchema,
  voidInvoiceSchema,
  type BuildingInput,
  type CashPaymentInput,
  type ContractInput,
  type EmployeeInviteInput,
  type MaintenanceRequestInput,
  type PropertyInput,
  type RoomInput,
  type TenantInput,
  type UtilityReadingInput,
} from "@smarthost/schemas";
import {
  addDays,
  addMonthsToPeriod,
  calcConsumption,
  calcProratedRent,
  calcServiceAmount,
  calcUtilityCost,
  type DraftInvoiceItem,
  UTILITY_LABEL,
} from "@smarthost/shared";
import { fail, fromPostgrestError, ok } from "../errors";

type Client = SupabaseClient;
type Id = { id: string };
type PgError = { code?: string; message?: string } | null;
type Res<T> = { data: T | null; error: PgError };

interface SafeParser<T> {
  safeParse(input: unknown): { success: true; data: T } | { success: false; error: { issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }> } };
}

/** Zod parse → typed data, or a VALIDATION_ERROR result with per-field messages (Vietnamese, from the schema). */
function parse<T>(schema: SafeParser<T>, input: unknown): { ok: true; data: T } | { ok: false; error: ReturnType<typeof fail> } {
  const r = schema.safeParse(input);
  if (r.success) return { ok: true, data: r.data };
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of r.error.issues) {
    const key = issue.path.map(String).join(".") || "_form";
    (fieldErrors[key] ??= []).push(issue.message);
  }
  const first = r.error.issues[0]?.message ?? "Dữ liệu không hợp lệ.";
  return { ok: false, error: fail("VALIDATION_ERROR", first, fieldErrors) };
}

async function run<T>(q: PromiseLike<Res<T>>): Promise<{ ok: true; data: T | null } | { ok: false; error: ReturnType<typeof fail> }> {
  const { data, error } = await q;
  if (error) return { ok: false, error: fromPostgrestError(error) };
  return { ok: true, data };
}

async function idResult(q: PromiseLike<Res<{ id: string } | string>>): Promise<ActionResult<Id>> {
  const r = await run(q);
  if (!r.ok) return r.error;
  if (!r.data) return fail("NOT_FOUND", "Không tìm thấy dữ liệu hoặc bạn không có quyền.");
  return ok({ id: typeof r.data === "string" ? r.data : r.data.id });
}

async function currentUserId(c: Client): Promise<string | null> {
  const { data } = await c.auth.getUser();
  return data.user?.id ?? null;
}

// ── properties / buildings / rooms ─────────────────────────────────────────
export async function createProperty(c: Client, ownerId: string, input: PropertyInput): Promise<ActionResult<Id>> {
  const p = parse(propertyInputSchema, input);
  if (!p.ok) return p.error;
  return idResult(c.from("properties").insert({ owner_id: ownerId, ...p.data }).select("id").single());
}

export async function updateProperty(c: Client, ownerId: string, id: string, input: PropertyInput): Promise<ActionResult<Id>> {
  const p = parse(propertyInputSchema, input);
  if (!p.ok) return p.error;
  return idResult(c.from("properties").update(p.data).eq("owner_id", ownerId).eq("id", id).select("id").maybeSingle());
}

export async function archiveProperty(c: Client, ownerId: string, id: string): Promise<ActionResult<Id>> {
  return idResult(c.from("properties").update({ status: "archived" }).eq("owner_id", ownerId).eq("id", id).select("id").maybeSingle());
}

/**
 * Registers a printed room QR code. The caller generates the random token and passes only its sha256 hex
 * (`tokenHash`); the raw token is shown once and never stored (room_qr_codes.token_hash).
 */
export async function createRoomQrCode(
  c: Client,
  ownerId: string,
  input: { roomId: string; purpose?: "room_info" | "tenant_onboarding" | "maintenance_report"; tokenHash: string },
): Promise<ActionResult<Id>> {
  const p = parse(roomQrCreateSchema, input);
  if (!p.ok) return p.error;
  if (!/^[0-9a-f]{64}$/.test(input.tokenHash)) return fail("VALIDATION_ERROR", "Mã QR không hợp lệ.");
  return idResult(
    c.from("room_qr_codes").insert({ owner_id: ownerId, room_id: p.data.roomId, purpose: p.data.purpose, token_hash: input.tokenHash }).select("id").single(),
  );
}

/** Creates the building and its floors (1..floorsCount) atomically. */
export async function createBuilding(c: Client, ownerId: string, input: BuildingInput): Promise<ActionResult<Id>> {
  void ownerId; // owner is derived from the property inside the DB function
  const p = parse(buildingInputSchema, input);
  if (!p.ok) return p.error;
  return idResult(
    c.rpc("create_building_with_floors", {
      p_property_id: p.data.propertyId,
      p_name: p.data.name,
      p_code: p.data.code,
      p_floors_count: p.data.floorsCount,
    }),
  );
}

function roomRow(d: ReturnType<typeof roomInputSchema.parse>) {
  return {
    floor_id: d.floorId ?? null,
    code: d.code,
    area_m2: d.areaM2 ?? null,
    base_rent_amount: d.baseRentAmount,
    deposit_amount: d.depositAmount,
    max_occupants: d.maxOccupants,
    amenities: d.amenities,
    description: d.description,
  };
}

export async function createRoom(c: Client, ownerId: string, input: RoomInput): Promise<ActionResult<Id>> {
  const p = parse(roomInputSchema, input);
  if (!p.ok) return p.error;
  const b = await run(c.from("buildings").select("id, property_id").eq("owner_id", ownerId).eq("id", p.data.buildingId).maybeSingle());
  if (!b.ok) return b.error;
  if (!b.data) return fail("NOT_FOUND", "Không tìm thấy tòa nhà.");
  const building = b.data as { id: string; property_id: string };
  return idResult(
    c.from("rooms")
      .insert({ owner_id: ownerId, property_id: building.property_id, building_id: building.id, ...roomRow(p.data) })
      .select("id")
      .single(),
  );
}

export async function updateRoom(c: Client, ownerId: string, id: string, input: RoomInput): Promise<ActionResult<Id>> {
  const p = parse(roomInputSchema, input);
  if (!p.ok) return p.error;
  // building/property of an existing room are not movable here (history: contracts, invoices)
  return idResult(c.from("rooms").update(roomRow(p.data)).eq("owner_id", ownerId).eq("id", id).select("id").maybeSingle());
}

export async function updateRoomStatus(
  c: Client,
  ownerId: string,
  input: { roomId: string; status: Exclude<RoomStatus, "occupied"> },
): Promise<ActionResult<Id>> {
  const p = parse(roomStatusUpdateSchema, input);
  if (!p.ok) return p.error;
  return idResult(
    c.from("rooms").update({ status: p.data.status }).eq("owner_id", ownerId).eq("id", p.data.roomId).select("id").maybeSingle(),
  );
}

// ── tenants / contracts ────────────────────────────────────────────────────
async function tenantRow(d: ReturnType<typeof tenantInputSchema.parse>, hashIdNumber: (raw: string) => Promise<string>) {
  const row: Record<string, unknown> = {
    full_name: d.fullName,
    phone: d.phone,
    email: d.email ?? null,
    date_of_birth: d.dateOfBirth ?? null,
    gender: d.gender ?? null,
    permanent_address: d.permanentAddress,
    occupation: d.occupation,
    emergency_contact_name: d.emergencyContactName,
    emergency_contact_phone: d.emergencyContactPhone ?? null,
    notes: d.notes,
  };
  if (d.idNumber) {
    // the raw CCCD number never leaves this function
    row.id_number_hash = await hashIdNumber(d.idNumber);
    row.id_number_last4 = d.idNumber.slice(-4);
    row.id_consent_at = new Date().toISOString();
  }
  return row;
}

/** `hashIdNumber` is injected by the server (HMAC with ID_NUMBER_HMAC_KEY); mobile never sends raw CCCD here. */
export async function createTenant(
  c: Client,
  ownerId: string,
  input: TenantInput,
  opts: { hashIdNumber: (raw: string) => Promise<string> },
): Promise<ActionResult<Id>> {
  const p = parse(tenantInputSchema, input);
  if (!p.ok) return p.error;
  const row = await tenantRow(p.data, opts.hashIdNumber);
  return idResult(c.from("tenants").insert({ owner_id: ownerId, ...row }).select("id").single());
}

export async function updateTenant(
  c: Client,
  ownerId: string,
  id: string,
  input: TenantInput,
  opts: { hashIdNumber: (raw: string) => Promise<string> },
): Promise<ActionResult<Id>> {
  const p = parse(tenantInputSchema, input);
  if (!p.ok) return p.error;
  const row = await tenantRow(p.data, opts.hashIdNumber);
  return idResult(c.from("tenants").update(row).eq("owner_id", ownerId).eq("id", id).select("id").maybeSingle());
}

/** Creates contract + contract_tenants, marks room occupied (DB function, overlap-safe). */
export async function createContract(c: Client, ownerId: string, input: ContractInput): Promise<ActionResult<Id>> {
  void ownerId;
  const p = parse(contractInputSchema, input);
  if (!p.ok) return p.error;
  const d = p.data;
  return idResult(
    c.rpc("create_rental_contract", {
      p_room_id: d.roomId,
      p_primary_tenant_id: d.primaryTenantId,
      p_co_tenant_ids: d.coTenantIds,
      p_start_date: d.startDate,
      p_end_date: d.endDate,
      p_rent_amount: d.rentAmount,
      p_deposit_amount: d.depositAmount,
      p_billing_day: d.billingDay,
      p_payment_due_days: d.paymentDueDays,
      p_terms: d.terms,
    }),
  );
}

export async function terminateContract(
  c: Client,
  ownerId: string,
  input: { contractId: string; terminatedOn: string; reason: string },
): Promise<ActionResult<Id>> {
  void ownerId;
  const p = parse(terminateContractSchema, input);
  if (!p.ok) return p.error;
  return idResult(
    c.rpc("terminate_rental_contract", {
      p_contract_id: p.data.contractId,
      p_terminated_on: p.data.terminatedOn,
      p_reason: p.data.reason,
    }),
  );
}

/**
 * Give a renter portal access — step 1 (owner/manager): create an invitation for the renter's email.
 * Returns the invitation id whether or not the email is registered (no account oracle — SEC-002).
 * Step 2 is acceptTenantInvitation(), called BY THE RENTER after signing in with that confirmed email.
 */
export async function inviteTenantAccount(
  c: Client,
  ownerId: string,
  input: { tenantId: string; email: string },
): Promise<ActionResult<Id>> {
  void ownerId;
  if (!/^\S+@\S+\.\S+$/.test(input.email.trim())) return fail("VALIDATION_ERROR", "Email không hợp lệ", { email: ["Email không hợp lệ"] });
  return idResult(c.rpc("invite_tenant_account", { p_tenant_id: input.tenantId, p_email: input.email.trim() }));
}

/** Renter accepts ONE invitation addressed to their confirmed email (explicit consent). Returns the tenant id. */
export async function acceptTenantInvitation(c: Client, invitationId: string): Promise<ActionResult<Id>> {
  return idResult(c.rpc("accept_tenant_invitation", { p_invitation_id: invitationId }));
}

export interface PendingInvitation {
  kind: "employee" | "tenant";
  invitationId: string;
  ownerName: string;
  role: string;
  createdAt: string;
}

/** Invitations addressed to the signed-in user's confirmed email (employee + renter). */
export async function listMyInvitations(c: Client): Promise<ActionResult<PendingInvitation[]>> {
  const r = await run(c.rpc("my_pending_invitations"));
  if (!r.ok) return r.error;
  const rows = (r.data ?? []) as Array<{ kind: "employee" | "tenant"; invitation_id: string; owner_name: string; role: string; created_at: string }>;
  return ok(rows.map((x) => ({ kind: x.kind, invitationId: x.invitation_id, ownerName: x.owner_name, role: x.role, createdAt: x.created_at })));
}

// ── utilities ──────────────────────────────────────────────────────────────
export async function upsertUtilityReading(c: Client, ownerId: string, input: UtilityReadingInput): Promise<ActionResult<Id>> {
  const p = parse(utilityReadingInputSchema, input);
  if (!p.ok) return p.error;
  const d = p.data;
  const userId = await currentUserId(c);
  if (!userId) return fail("UNAUTHENTICATED", "Phiên đăng nhập đã hết hạn.");

  const existing = await run(
    c.from("utility_readings").select("id").eq("owner_id", ownerId).eq("room_id", d.roomId)
      .eq("utility_type", d.utilityType).eq("period", d.period).maybeSingle(),
  );
  if (!existing.ok) return existing.error;
  const existingId = (existing.data as { id: string } | null)?.id;
  if (existingId) {
    // a reading that is already billed on a live invoice must not change silently
    // void invoices do not count: "hủy hóa đơn rồi sửa chỉ số" must actually work
    const billed = await run(
      c.from("invoice_items").select("invoice_id, invoices!inner(status)")
        .eq("utility_reading_id", existingId).neq("invoices.status", "void").limit(1),
    );
    if (!billed.ok) return billed.error;
    if (Array.isArray(billed.data) && billed.data.length > 0) {
      return fail("CONFLICT", "Chỉ số này đã được lập hóa đơn. Hủy hóa đơn trước khi sửa chỉ số.");
    }
  }
  const row = {
    owner_id: ownerId,
    room_id: d.roomId,
    utility_type: d.utilityType,
    period: d.period,
    previous_value: d.previousValue,
    current_value: d.currentValue,
    meter_reset: d.meterReset,
    photo_path: d.photoPath ?? null,
    source: d.source,
    ocr_confidence: d.ocrConfidence ?? null,
    recorded_by: userId,
    confirmed_by: userId,
    confirmed_at: new Date().toISOString(),
  };
  return idResult(
    c.from("utility_readings").upsert(row, { onConflict: "room_id,utility_type,period" }).select("id").single(),
  );
}

// ── invoices ───────────────────────────────────────────────────────────────
function pickRate(rates: UtilityRate[], propertyId: string, type: string, period: string): UtilityRate | undefined {
  const valid = rates.filter(
    (r) => r.utility_type === type && r.effective_from <= period && (!r.effective_to || r.effective_to > period),
  );
  const sorted = (xs: UtilityRate[]) => [...xs].sort((a, b) => b.effective_from.localeCompare(a.effective_from));
  return sorted(valid.filter((r) => r.property_id === propertyId))[0] ?? sorted(valid.filter((r) => r.property_id === null))[0];
}

/**
 * Builds invoice lines for one contract using the shared billing formulas (packages/shared/src/billing.ts).
 * Exported for unit tests and invoice previews.
 */
export function buildInvoiceDraftItems(args: {
  contract: Pick<RentalContract, "rent_amount" | "start_date" | "end_date">;
  period: string;
  occupants: number;
  readings: UtilityReading[];
  rates: UtilityRate[];
  propertyId: string;
  roomServices: RoomService[];
  services: Service[];
}): DraftInvoiceItem[] {
  const { contract, period, occupants, readings, rates, propertyId, roomServices, services } = args;
  const monthEnd = addDays(addMonthsToPeriod(period, 1), -1);
  const from = contract.start_date > period ? contract.start_date : period;
  const to = contract.end_date < monthEnd ? contract.end_date : monthEnd;
  const rent = calcProratedRent(Number(contract.rent_amount), period, from, to);
  const items: DraftInvoiceItem[] = [
    { item_type: "rent", description: "Tiền phòng", quantity: 1, unit_price_amount: rent, amount: rent },
  ];
  for (const reading of readings) {
    const label = UTILITY_LABEL[reading.utility_type].label;
    const rate = pickRate(rates, propertyId, reading.utility_type, period);
    // a recorded reading without a price must not silently disappear from the invoice
    if (!rate) throw new Error(`chưa có bảng giá ${label.toLowerCase()} áp dụng cho kỳ này`);
    const used = calcConsumption({
      previous_value: Number(reading.previous_value),
      current_value: Number(reading.current_value),
      meter_reset: reading.meter_reset,
    });
    const amount = calcUtilityCost(used, {
      pricing_model: rate.pricing_model,
      unit_price_amount: rate.unit_price_amount === null ? null : Number(rate.unit_price_amount),
      tiers: rate.tiers,
    });
    const tiered = rate.pricing_model === "tiered";
    items.push({
      item_type: reading.utility_type,
      description: `Tiền ${label.toLowerCase()} (${Number(reading.previous_value)} → ${Number(reading.current_value)}${tiered ? ", giá bậc thang" : ""})`,
      quantity: used,
      // tiered: average price per unit (display only — the amount comes from the tier formula)
      unit_price_amount: tiered ? (used > 0 ? Math.round(amount / used) : 0) : Number(rate.unit_price_amount ?? 0),
      amount,
      utility_reading_id: reading.id,
    });
  }
  const sMap = new Map(services.map((s) => [s.id, s]));
  for (const rs of roomServices) {
    const svc = sMap.get(rs.service_id);
    if (!svc || !svc.is_active || !rs.is_active || svc.pricing_type === "metered") continue;
    const unit = Number(rs.unit_price_amount ?? svc.unit_price_amount);
    const { quantity, amount } = calcServiceAmount(svc.pricing_type, unit, Number(rs.quantity), occupants);
    if (amount === 0) continue;
    items.push({ item_type: "service", description: svc.name, quantity, unit_price_amount: unit, amount, service_id: svc.id });
  }
  return items;
}

/** Idempotent per (contract, period). Returns how many invoices were created vs already existed. */
export async function generateInvoices(
  c: Client,
  ownerId: string,
  input: { period: string; propertyId?: string },
): Promise<ActionResult<{ created: number; skipped: number }>> {
  const p = parse(generateInvoicesSchema, input);
  if (!p.ok) return p.error;
  const { period, propertyId } = p.data;
  const monthEnd = addDays(addMonthsToPeriod(period, 1), -1);

  const [contractsR, roomsR, linksR, readingsR, ratesR, roomServicesR, servicesR] = await Promise.all([
    // terminated contracts are still billed for the months they covered (final prorated month)
    run(c.from("rental_contracts").select("*").eq("owner_id", ownerId).in("status", ["active", "terminated"])
      .lte("start_date", monthEnd).gte("end_date", period)),
    run(c.from("rooms").select("id, property_id").eq("owner_id", ownerId)),
    run(c.from("contract_tenants").select("contract_id, left_at").eq("owner_id", ownerId)),
    run(c.from("utility_readings").select("*").eq("owner_id", ownerId).eq("period", period)),
    run(c.from("utility_rates").select("*").eq("owner_id", ownerId)),
    run(c.from("room_services").select("*").eq("owner_id", ownerId)),
    run(c.from("services").select("*").eq("owner_id", ownerId)),
  ]);
  for (const r of [contractsR, roomsR, linksR, readingsR, ratesR, roomServicesR, servicesR]) if (!r.ok) return r.error;

  const rooms = new Map(((roomsR.ok && roomsR.data) as Pick<Room, "id" | "property_id">[]).map((r) => [r.id, r]));
  const contracts = ((contractsR.ok && contractsR.data) as RentalContract[]).filter(
    (ct) => !propertyId || rooms.get(ct.room_id)?.property_id === propertyId,
  );
  const links = (linksR.ok && linksR.data) as Pick<ContractTenant, "contract_id" | "left_at">[];
  const readings = (readingsR.ok && readingsR.data) as UtilityReading[];
  const rates = (ratesR.ok && ratesR.data) as UtilityRate[];
  const roomServices = (roomServicesR.ok && roomServicesR.data) as RoomService[];
  const services = (servicesR.ok && servicesR.data) as Service[];

  let created = 0;
  let skipped = 0;
  const failures: string[] = [];
  for (const contract of contracts) {
    const room = rooms.get(contract.room_id);
    if (!room) continue;
    let items: DraftInvoiceItem[];
    try {
      items = buildInvoiceDraftItems({
        contract,
        period,
        occupants: Math.max(1, links.filter((l) => l.contract_id === contract.id && !l.left_at).length),
        readings: readings.filter((r) => r.room_id === contract.room_id),
        rates,
        propertyId: room.property_id,
        roomServices: roomServices.filter((rs) => rs.room_id === contract.room_id),
        services,
      });
    } catch (e) {
      failures.push(`${contract.contract_no}: ${(e as Error).message}`);
      continue;
    }
    const r = await run(
      c.rpc("create_invoice_with_items", { p_contract_id: contract.id, p_period: period, p_items: items }),
    );
    if (!r.ok) {
      failures.push(`${contract.contract_no}: ${r.error.error.message}`);
      continue;
    }
    if ((r.data as { created?: boolean } | null)?.created) created++;
    else skipped++;
  }
  if (failures.length > 0) {
    return fail(
      "CONFLICT",
      `Đã tạo ${created} hóa đơn, bỏ qua ${skipped}; ${failures.length} hợp đồng lỗi: ${failures.slice(0, 3).join("; ")}`,
    );
  }
  return ok({ created, skipped });
}

export async function issueInvoice(c: Client, ownerId: string, input: { invoiceId: string; dueDate: string }): Promise<ActionResult<Id>> {
  void ownerId;
  const p = parse(issueInvoiceSchema, input);
  if (!p.ok) return p.error;
  return idResult(c.rpc("issue_invoice", { p_invoice_id: p.data.invoiceId, p_due_date: p.data.dueDate }));
}

export async function voidInvoice(c: Client, ownerId: string, input: { invoiceId: string; reason: string }): Promise<ActionResult<Id>> {
  void ownerId;
  const p = parse(voidInvoiceSchema, input);
  if (!p.ok) return p.error;
  return idResult(c.rpc("void_invoice", { p_invoice_id: p.data.invoiceId, p_reason: p.data.reason }));
}

// ── payments ───────────────────────────────────────────────────────────────
/** Calls apply_payment() — idempotent on idempotencyKey. */
export async function recordCashPayment(c: Client, ownerId: string, input: CashPaymentInput): Promise<ActionResult<Id>> {
  void ownerId;
  const p = parse(cashPaymentSchema, input);
  if (!p.ok) return p.error;
  const r = await run(
    c.rpc("apply_payment", {
      p_invoice_id: p.data.invoiceId,
      p_amount: p.data.amount,
      p_method: "cash",
      p_paid_at: p.data.paidAt,
      p_webhook_event_id: null,
      p_idempotency_key: p.data.idempotencyKey,
      p_notes: p.data.notes,
    }),
  );
  if (!r.ok) return r.error;
  const payment = r.data as { id?: string | null } | null;
  if (!payment?.id) return fail("CONFLICT", "Không ghi nhận được thanh toán cho hóa đơn này.");
  return ok({ id: payment.id });
}

/** New export: reverse a confirmed payment (keeps history; recomputes the invoice). */
export async function reversePayment(c: Client, ownerId: string, input: { paymentId: string; reason: string }): Promise<ActionResult<Id>> {
  void ownerId;
  if (!input.reason?.trim()) return fail("VALIDATION_ERROR", "Nhập lý do đảo thanh toán", { reason: ["Nhập lý do đảo thanh toán"] });
  return idResult(c.rpc("reverse_payment", { p_payment_id: input.paymentId, p_reason: input.reason.trim() }));
}

// ── maintenance / employees / notifications ────────────────────────────────
/** Works for owner-side users and tenants; owner_id is derived from the room in the DB, not from input. */
export async function createMaintenanceRequest(c: Client, input: MaintenanceRequestInput): Promise<ActionResult<Id>> {
  const p = parse(maintenanceRequestInputSchema, input);
  if (!p.ok) return p.error;
  return idResult(
    c.rpc("create_maintenance_request", {
      p_room_id: p.data.roomId,
      p_title: p.data.title,
      p_description: p.data.description,
      p_category: p.data.category,
      p_priority: p.data.priority,
      p_photo_paths: p.data.photoPaths,
    }),
  );
}

export async function updateMaintenanceRequest(
  c: Client,
  ownerId: string,
  input: {
    requestId: string;
    status: Exclude<MaintenanceStatus, "open">;
    assignedEmployeeId?: string | null;
    costAmount?: number | null;
    note?: string | null;
  },
): Promise<ActionResult<Id>> {
  const p = parse(maintenanceUpdateSchema, input);
  if (!p.ok) return p.error;
  const d = p.data;
  const patch: Record<string, unknown> = { status: d.status };
  if (d.assignedEmployeeId !== undefined) patch.assigned_employee_id = d.assignedEmployeeId;
  if (d.costAmount !== undefined) patch.cost_amount = d.costAmount;
  if (d.status === "resolved" || d.status === "closed") patch.resolved_at = new Date().toISOString();
  // `note` has no column yet (history table planned) — intentionally not persisted.
  return idResult(
    c.from("maintenance_requests").update(patch).eq("owner_id", ownerId).eq("id", d.requestId).select("id").maybeSingle(),
  );
}

export async function inviteEmployee(c: Client, ownerId: string, input: EmployeeInviteInput): Promise<ActionResult<Id>> {
  void ownerId; // invite_employee() uses auth.uid() as the owner
  const p = parse(employeeInviteSchema, input);
  if (!p.ok) return p.error;
  return idResult(
    c.rpc("invite_employee", {
      p_full_name: p.data.fullName,
      p_email: p.data.email,
      p_phone: p.data.phone ?? null,
      p_role: p.data.role,
      p_property_ids: p.data.propertyIds,
    }),
  );
}

/**
 * Invited MANAGER/STAFF accept ONE invitation explicitly (SEC-001: bulk auto-accept was withdrawn because it would
 * also accept an attacker's invitation). Returns the employer's owner id.
 */
export async function acceptEmployeeInvite(c: Client, employeeId: string): Promise<ActionResult<{ ownerId: string }>> {
  const r = await run(c.rpc("accept_employee_invite", { p_employee_id: employeeId }));
  if (!r.ok) return r.error;
  return ok({ ownerId: String(r.data) });
}

export async function markNotificationRead(c: Client, notificationId: string): Promise<ActionResult<Id>> {
  return idResult(
    c.from("notifications")
      .update({ read_at: new Date().toISOString(), status: "read" })
      .eq("id", notificationId)
      .select("id")
      .maybeSingle(),
  );
}

// ── owner verification (platform) ──────────────────────────────────────────
export async function submitOwnerVerification(
  c: Client,
  ownerId: string,
  input: { businessName?: string | null; taxCode?: string; documentPaths: string[] },
): Promise<ActionResult<Id>> {
  const p = parse(ownerVerificationSchema, { ...input, businessName: input.businessName ?? undefined });
  if (!p.ok) return p.error;
  if (p.data.documentPaths.some((path) => path.split("/")[0] !== ownerId)) {
    return fail("VALIDATION_ERROR", "Đường dẫn giấy tờ không hợp lệ.");
  }
  return idResult(
    c.from("owner_verifications")
      .insert({
        owner_id: ownerId,
        status: "pending",
        business_name: p.data.businessName,
        tax_code: p.data.taxCode ?? null,
        document_paths: p.data.documentPaths,
      })
      .select("id")
      .single(),
  );
}

export async function reviewOwnerVerification(
  c: Client,
  input: { verificationId: string; decision: "approved" | "rejected"; rejectionReason?: string | null },
): Promise<ActionResult<Id>> {
  const p = parse(reviewVerificationSchema, { ...input, rejectionReason: input.rejectionReason ?? undefined });
  if (!p.ok) return p.error;
  return idResult(
    c.rpc("review_owner_verification", {
      p_verification_id: p.data.verificationId,
      p_decision: p.data.decision,
      p_rejection_reason: p.data.rejectionReason,
    }),
  );
}

// renter portal (contract requests, repair ratings) + platform admin (owner lock, plans)
export * from "./portal-admin";

// owner operations (manual SePay matching, contract renewal, employee lock, first-run setup)
export * from "./owner-ops";
