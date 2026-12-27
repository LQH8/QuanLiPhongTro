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
  Invoice,
  MaintenanceStatus,
  MeterHandover,
  RentalContract,
  Room,
  RoomService,
  RoomStatus,
  Service,
  UtilityRate,
  UtilityReading,
  UtilityType,
} from "@smarthost/types";
import {
  buildingInputSchema,
  buildingUpdateSchema,
  cashPaymentSchema,
  contractInputSchema,
  employeeInviteSchema,
  invitedEmailSchema,
  confirmReadingsSchema,
  draftInvoiceEditSchema,
  expoPushTokenSchema,
  generateInvoicesSchema,
  issueInvoiceSchema,
  issueInvoicesSchema,
  maintenanceRequestInputSchema,
  maintenanceUpdateSchema,
  ownerVerificationSchema,
  planChangeSchema,
  propertyInputSchema,
  pushDeviceSchema,
  reviewVerificationSchema,
  roomCreateSchema,
  roomInputSchema,
  roomQrCreateSchema,
  roomQrRevokeSchema,
  roomStatusUpdateSchema,
  tenantInputSchema,
  terminateContractSchema,
  utilityReadingInputSchema,
  voidInvoiceSchema,
  type BuildingInput,
  type BuildingUpdateInput,
  type CashPaymentInput,
  type ContractInput,
  type DraftInvoiceEditInput,
  type EmployeeInviteInput,
  type InvitedEmailInput,
  type MaintenanceRequestInput,
  type PropertyInput,
  type PushDeviceInput,
  type RoomCreateInput,
  type RoomInput,
  type TenantInput,
  type TerminateContractInput,
  type UtilityReadingInput,
} from "@smarthost/schemas";
import {
  addDays,
  addMonthsToPeriod,
  calcConsumption,
  calcProratedAmount,
  calcRentSegments,
  calcServiceAmount,
  calcUtilityCost,
  type DraftInvoiceItem,
  isMeterPhotoPath,
  formatDate,
  occupiedDays,
  todayVN,
  UTILITY_LABEL,
} from "@smarthost/shared";
import { fail, fromPostgrestError, isSchemaMissing, ok } from "../errors";
import { loadHandovers } from "../supabase/handovers";
import { DataSourceError, manyAll, manyAllIn } from "../supabase/query";
import { meterSegmentsFor, segmentsFromReadings, type MeterSegment } from "./meter-split";
import { bulkRoomsPayload, callCreateRoomsBulk } from "./room-batch";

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

/** Back to daily use; the plan's property limit is re-checked by the database (PLAN_LIMIT_REACHED). */
export async function restoreProperty(c: Client, ownerId: string, id: string): Promise<ActionResult<Id>> {
  return idResult(c.from("properties").update({ status: "active" }).eq("owner_id", ownerId).eq("id", id).select("id").maybeSingle());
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

/** Printed codes that were lost or replaced stop working (/r/<token> shows "không hợp lệ"). Returns how many were live. */
export async function revokeRoomQrCodes(c: Client, ownerId: string, input: { roomId: string; keepId?: string }): Promise<ActionResult<{ revoked: number }>> {
  const p = parse(roomQrRevokeSchema, input);
  if (!p.ok) return p.error;
  const live = await run(c.from("room_qr_codes").select("id").eq("owner_id", ownerId).eq("room_id", p.data.roomId).is("revoked_at", null));
  if (!live.ok) return live.error;
  const ids = ((live.data ?? []) as Id[]).map((r) => r.id).filter((id) => id !== p.data.keepId);
  if (ids.length === 0) return ok({ revoked: 0 });
  const r = await run(c.from("room_qr_codes").update({ revoked_at: new Date().toISOString() }).eq("owner_id", ownerId).in("id", ids).is("revoked_at", null).select("id"));
  if (!r.ok) return r.error;
  return ok({ revoked: ((r.data ?? []) as Id[]).length });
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

/** Renames a building and sets its number of floors (new ones on top; only empty top floors can go). */
export async function updateBuilding(c: Client, ownerId: string, input: BuildingUpdateInput): Promise<ActionResult<Id>> {
  void ownerId; // re-checked against the building's owner inside the DB function
  const p = parse(buildingUpdateSchema, input);
  if (!p.ok) return p.error;
  return idResult(
    c.rpc("update_building", { p_building_id: p.data.buildingId, p_name: p.data.name, p_code: p.data.code, p_floors_count: p.data.floorsCount }),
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

/**
 * One room. With services or equipment attached it goes through create_rooms_bulk (one transaction: room + services +
 * assets, or nothing); a bare room keeps the plain insert, so it also works before migration 20261224000100 is applied.
 */
export async function createRoom(c: Client, ownerId: string, input: RoomCreateInput): Promise<ActionResult<Id>> {
  const p = parse(roomCreateSchema, input);
  if (!p.ok) return p.error;
  if (p.data.services.length || p.data.assets.length) {
    const { buildingId, services, ...room } = p.data;
    const r = await callCreateRoomsBulk(c, bulkRoomsPayload(ownerId, buildingId, [room], services));
    return r.ok ? ok({ id: r.data.ids[0] as string }) : r;
  }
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
  // null = the owner emptied the date; undefined = the form did not carry the field
  if (d.residenceRegisteredOn !== undefined) row.residence_registered_on = d.residenceRegisteredOn;
  if (d.residenceExpiresOn !== undefined) row.residence_expires_on = d.residenceExpiresOn;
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
  if (!p.data.allowSamePhone) {
    const phone = p.data.phone;
    // numbers saved before phones were normalized may still start with +84
    const same = await run(
      c.from("tenants").select("full_name").eq("owner_id", ownerId).in("phone", [phone, `+84${phone.slice(1)}`]).limit(1),
    );
    if (!same.ok) return same.error;
    const found = (same.data as Array<{ full_name: string }> | null)?.[0];
    if (found) {
      return fail("CONFLICT", `Số ${phone} đã có ở người thuê ${found.full_name}.`, {
        allowSamePhone: [`Người thuê ${found.full_name} đã dùng số này. Nếu đúng là hai người dùng chung số, tích ô này rồi lưu lại.`],
      });
    }
  }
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
      // printed on the contract document (20261228000100); sent only when not the default, so a database without that
      // migration keeps accepting the 10-argument call
      ...(d.depositRefundDays !== 30 ? { p_deposit_refund_days: d.depositRefundDays } : {}),
      ...(d.noticeDays !== 30 ? { p_notice_days: d.noticeDays } : {}),
      ...(d.paymentMethod !== "bank_transfer" ? { p_payment_method: d.paymentMethod } : {}),
    }),
  );
}

export async function terminateContract(
  c: Client,
  ownerId: string,
  input: TerminateContractInput,
): Promise<ActionResult<Id>> {
  void ownerId;
  const p = parse(terminateContractSchema, input);
  if (!p.ok) return p.error;
  const readings = p.data.finalReadings.map((r) => ({ utility_type: r.utilityType, value: r.value }));
  const typed = p.data.terminationType !== "mutual";
  return idResult(
    c.rpc("terminate_rental_contract", {
      p_contract_id: p.data.contractId,
      p_terminated_on: p.data.terminatedOn,
      p_reason: p.data.reason,
      // the short form keeps working on a database without 20261226000100 / 20261228000200
      ...(readings.length > 0 || typed ? { p_final_readings: readings } : {}),
      ...(typed ? { p_type: p.data.terminationType, p_ground: p.data.ground ?? null, p_notice_on: p.data.noticeOn ?? null } : {}),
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
  // a reading may only reference a photo of this owner, room and period (see @smarthost/shared meter-photo.ts)
  if (d.photoPath && !isMeterPhotoPath(d.photoPath, ownerId, d.roomId, d.period)) {
    return fail("VALIDATION_ERROR", "Ảnh đồng hồ không hợp lệ.", { photoPath: ["Ảnh không thuộc phòng này."] });
  }
  // "ocr" is a claim about a photo: without the photo it was read from it is not accepted, and a manual reading never
  // carries an OCR confidence (the label is audit evidence, not decoration)
  if (d.source === "ocr" && !d.photoPath) {
    return fail("VALIDATION_ERROR", "Chỉ số đọc tự động phải kèm ảnh đồng hồ.", { photoPath: ["Thiếu ảnh đồng hồ."] });
  }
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
    ocr_confidence: d.source === "ocr" ? (d.ocrConfidence ?? null) : null,
    recorded_by: userId,
    confirmed_by: userId,
    confirmed_at: new Date().toISOString(),
  };
  return idResult(
    c.from("utility_readings").upsert(row, { onConflict: "room_id,utility_type,period" }).select("id").single(),
  );
}

/**
 * OWNER / MANAGER approves readings recorded by staff; until then generateInvoices leaves the room out. The database
 * ignores a confirmation sent by STAFF (trigger reading_attribution) and drops it when STAFF change the value.
 */
export async function confirmReadings(c: Client, ownerId: string, input: { readingIds: string[]; seenAt: string }): Promise<ActionResult<{ confirmed: number; changed: number }>> {
  const p = parse(confirmReadingsSchema, input);
  if (!p.ok) return p.error;
  const userId = await currentUserId(c);
  if (!userId) return fail("UNAUTHENTICATED", "Phiên đăng nhập đã hết hạn.");
  const ids = [...new Set(p.data.readingIds)];
  let confirmed = 0;
  // chunks keep the request URL short (ids travel in the query string)
  for (let i = 0; i < ids.length; i += 100) {
    const r = await run(
      c.from("utility_readings").update({ confirmed_by: userId, confirmed_at: new Date().toISOString() })
        .eq("owner_id", ownerId).in("id", ids.slice(i, i + 100)).is("confirmed_at", null).lte("updated_at", p.data.seenAt).select("id"),
    );
    if (!r.ok) return r.error;
    confirmed += ((r.data ?? []) as Id[]).length;
  }
  return ok({ confirmed, changed: ids.length - confirmed });
}

// ── invoices ───────────────────────────────────────────────────────────────
export function pickRate(rates: UtilityRate[], propertyId: string, type: string, period: string): UtilityRate | undefined {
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
  contract: Pick<RentalContract, "rent_amount" | "start_date" | "end_date"> &
    Partial<Pick<RentalContract, "next_rent_amount" | "next_rent_from" | "prev_rents">>;
  period: string;
  occupants: number;
  /** the month's readings, used whole when `meters` is not given (one contract per room) */
  readings: UtilityReading[];
  /** the part of each meter this contract pays for (mid-month changeover, see meter-split.ts) */
  meters?: MeterSegment[];
  rates: UtilityRate[];
  propertyId: string;
  roomServices: RoomService[];
  services: Service[];
}): DraftInvoiceItem[] {
  const { contract, period, occupants, readings, rates, propertyId, roomServices, services } = args;
  const monthEnd = addDays(addMonthsToPeriod(period, 1), -1);
  const from = contract.start_date > period ? contract.start_date : period;
  const to = contract.end_date < monthEnd ? contract.end_date : monthEnd;
  const { days, total } = occupiedDays(period, from, to);
  const partial = days < total;
  // an annex's new rent applies from next_rent_from — the month is split around that day (billing.ts)
  const next =
    contract.next_rent_amount != null && contract.next_rent_from ? { amount: Number(contract.next_rent_amount), from: contract.next_rent_from } : null;
  const segments = calcRentSegments({ rentAmount: Number(contract.rent_amount), period, from, to, next, previous: contract.prev_rents ?? [] });
  const items: DraftInvoiceItem[] = segments.map((seg, i) => {
    const changed = segments.length > 1 && i > 0;
    const label = changed ? `Tiền phòng giá mới từ ${formatDate(seg.from)}` : "Tiền phòng";
    return {
      item_type: "rent",
      description: seg.days < seg.total ? `${label} (${seg.days}/${seg.total} ngày)` : label,
      quantity: 1,
      unit_price_amount: seg.amount,
      amount: seg.amount,
    };
  });
  for (const m of args.meters ?? segmentsFromReadings(readings)) {
    const label = UTILITY_LABEL[m.utility_type].label;
    const rate = pickRate(rates, propertyId, m.utility_type, period);
    // a recorded reading without a price must not silently disappear from the invoice
    if (!rate) throw new Error(`chưa có bảng giá ${label.toLowerCase()} áp dụng cho kỳ này`);
    const used = calcConsumption({ previous_value: m.start, current_value: m.end, meter_reset: m.meter_reset });
    const amount = calcUtilityCost(used, {
      pricing_model: rate.pricing_model,
      unit_price_amount: rate.unit_price_amount === null ? null : Number(rate.unit_price_amount),
      tiers: rate.tiers,
    });
    const tiered = rate.pricing_model === "tiered";
    const notes = [tiered ? "giá bậc thang" : null, m.ends_at_move_out ? "chốt khi trả phòng" : null].filter(Boolean).join(", ");
    items.push({
      item_type: m.utility_type,
      description: `Tiền ${label.toLowerCase()} (${m.start} → ${m.end}${notes ? `, ${notes}` : ""})`,
      quantity: used,
      // tiered: average price per unit (display only — the amount comes from the tier formula)
      unit_price_amount: tiered ? (used > 0 ? Math.round(amount / used) : 0) : Number(rate.unit_price_amount ?? 0),
      amount,
      utility_reading_id: m.reading_id,
    });
  }
  const sMap = new Map(services.map((s) => [s.id, s]));
  for (const rs of roomServices) {
    const svc = sMap.get(rs.service_id);
    if (!svc || !svc.is_active || !rs.is_active || svc.pricing_type === "metered") continue;
    const unit = Number(rs.unit_price_amount ?? svc.unit_price_amount);
    const { quantity, amount: full } = calcServiceAmount(svc.pricing_type, unit, Number(rs.quantity), occupants);
    // a partial month pays the days lived, like rent — a changeover never charges the room's services twice
    const amount = partial ? calcProratedAmount(full, period, from, to) : full;
    if (amount === 0) continue;
    items.push({
      item_type: "service",
      description: partial ? `${svc.name} (${days}/${total} ngày)` : svc.name,
      quantity,
      unit_price_amount: unit,
      amount,
      service_id: svc.id,
    });
  }
  return items;
}

export interface GenerateInvoicesResult {
  created: number;
  /** already had an invoice for the period */
  skipped: number;
  invoiceIds: string[];
  /** rooms with a metered price but no reading: left out, or billed without that line when `includeMissingReadings` */
  missingReadings: Array<{ roomCode: string; types: UtilityType[]; billed: boolean }>;
  /** rooms left out because a reading recorded by staff still waits for the owner's or manager's approval */
  unconfirmed: Array<{ roomCode: string; types: UtilityType[] }>;
  /** contracts still "active" whose end date passed before the period: the renter may still live there, nothing is billed */
  lapsed: Array<{ roomCode: string; contractNo: string; endDate: string }>;
}

/** Water charged per head / per room as a service: that room has no water meter to read. */
const WATER_SERVICE = /nước(?! uống)/i;

/** Idempotent per (contract, period). Returns how many invoices were created vs already existed. */
export async function generateInvoices(
  c: Client,
  ownerId: string,
  input: { period: string; propertyId?: string; contractId?: string; includeMissingReadings?: boolean },
): Promise<ActionResult<GenerateInvoicesResult>> {
  const p = parse(generateInvoicesSchema, input);
  if (!p.ok) return p.error;
  const { period, propertyId, contractId, includeMissingReadings = false } = p.data;
  const monthEnd = addDays(addMonthsToPeriod(period, 1), -1);
  const prevPeriod = addMonthsToPeriod(period, -1);

  // Every list is read in full (PostgREST caps a plain select at 1000 rows — a silent cut would drop service lines,
  // readings or co-tenants from invoices). contract_tenants is read only for the contracts being billed.
  let contracts: RentalContract[];
  let roomContracts: RentalContract[];
  let rooms: Map<string, Pick<Room, "id" | "property_id" | "code">>;
  let lapsedRows: RentalContract[];
  let invoiced: Set<string>;
  let links: Pick<ContractTenant, "contract_id" | "joined_at" | "left_at">[];
  let readings: UtilityReading[];
  let previousReadings: UtilityReading[];
  let handovers: MeterHandover[];
  let rates: UtilityRate[];
  let roomServices: RoomService[];
  let services: Service[];
  try {
    const [contractRows, roomRows, readingRows, prevRows, handoverRows, rateRows, roomServiceRows, serviceRows, lapsedAll, invoiceRows] = await Promise.all([
      // terminated contracts are still billed for the months they covered (final prorated month)
      manyAll<RentalContract>(
        () => c.from("rental_contracts").select("*").eq("owner_id", ownerId).in("status", ["active", "terminated"])
          .lte("start_date", monthEnd).gte("end_date", period).order("id"),
        "hợp đồng",
      ),
      manyAll<Pick<Room, "id" | "property_id" | "code">>(() => c.from("rooms").select("id, property_id, code").eq("owner_id", ownerId).order("id"), "phòng"),
      manyAll<UtilityReading>(() => c.from("utility_readings").select("*").eq("owner_id", ownerId).eq("period", period).order("id"), "chỉ số"),
      manyAll<UtilityReading>(() => c.from("utility_readings").select("*").eq("owner_id", ownerId).eq("period", prevPeriod).order("id"), "chỉ số tháng trước"),
      loadHandovers(c, ownerId, period, monthEnd),
      manyAll<UtilityRate>(() => c.from("utility_rates").select("*").eq("owner_id", ownerId).order("id"), "đơn giá"),
      manyAll<RoomService>(() => c.from("room_services").select("*").eq("owner_id", ownerId).order("id"), "dịch vụ phòng"),
      manyAll<Service>(() => c.from("services").select("*").eq("owner_id", ownerId).order("id"), "dịch vụ"),
      manyAll<RentalContract>(
        () => c.from("rental_contracts").select("*").eq("owner_id", ownerId).eq("status", "active").lte("end_date", addDays(period, -1)).order("id"),
        "hợp đồng quá hạn",
      ),
      manyAll<Pick<Invoice, "id" | "contract_id" | "status" | "kind">>(
        // every column: `kind` is missing on a database without 20270104000100
        () => c.from("invoices").select("*").eq("owner_id", ownerId).eq("period", period).order("id"),
        "hóa đơn",
      ),
    ]);
    lapsedRows = contractId ? [] : lapsedAll;
    invoiced = new Set(invoiceRows.filter((i) => i.status !== "void" && i.kind !== "supplementary").map((i) => i.contract_id));
    rooms = new Map(roomRows.map((r) => [r.id, r]));
    // every contract of a room billed this month is needed to split its meter, even when only one is generated
    roomContracts = contractRows.filter((ct) => !propertyId || rooms.get(ct.room_id)?.property_id === propertyId);
    contracts = roomContracts.filter((ct) => !contractId || ct.id === contractId);
    links = await manyAllIn<Pick<ContractTenant, "contract_id" | "joined_at" | "left_at">>(
      contracts.map((ct) => ct.id),
      (chunk) =>
        c.from("contract_tenants").select("contract_id, joined_at, left_at").eq("owner_id", ownerId).in("contract_id", chunk)
          .order("contract_id").order("tenant_id"),
      "người ở",
    );
    [readings, previousReadings, handovers, rates, roomServices, services] = [readingRows, prevRows, handoverRows, rateRows, roomServiceRows, serviceRows];
  } catch (e) {
    if (e instanceof DataSourceError) return fromPostgrestError((e.cause ?? { code: e.code }) as { code?: string; message?: string });
    throw e;
  }

  let created = 0;
  let skipped = 0;
  const invoiceIds: string[] = [];
  const failures: string[] = [];
  const missingReadings: GenerateInvoicesResult["missingReadings"] = [];
  const unconfirmed: GenerateInvoicesResult["unconfirmed"] = [];
  const lapsed = lapsedRows
    .filter((ct) => !propertyId || rooms.get(ct.room_id)?.property_id === propertyId)
    .map((ct) => ({ roomCode: rooms.get(ct.room_id)?.code ?? "", contractNo: ct.contract_no, endDate: ct.end_date }));
  const serviceName = new Map(services.filter((s) => s.is_active).map((s) => [s.id, s.name]));
  for (const contract of contracts) {
    const room = rooms.get(contract.room_id);
    if (!room) continue;
    const roomReadings = readings.filter((r) => r.room_id === contract.room_id);
    // a single contract (move-out) is billed on the spot by someone who may approve; the monthly run waits
    const waiting = contractId || invoiced.has(contract.id) ? [] : roomReadings.filter((r) => r.confirmed_at === null);
    if (waiting.length > 0) {
      if (!unconfirmed.some((u) => u.roomCode === room.code)) unconfirmed.push({ roomCode: room.code, types: waiting.map((r) => r.utility_type) });
      continue;
    }
    const meters = meterSegmentsFor({
      contract,
      roomContracts: roomContracts.filter((ct) => ct.room_id === contract.room_id),
      readings: roomReadings,
      previousReadings: previousReadings.filter((r) => r.room_id === contract.room_id),
      handovers: handovers.filter((h) => h.room_id === contract.room_id),
    });
    if (!invoiced.has(contract.id)) {
      const waterIsService = roomServices.some((rs) => rs.room_id === room.id && rs.is_active && WATER_SERVICE.test(serviceName.get(rs.service_id) ?? ""));
      const types = (["electricity", "water"] as const).filter(
        (t) => !meters.some((m) => m.utility_type === t) && !(t === "water" && waterIsService) && pickRate(rates, room.property_id, t, period),
      );
      if (types.length > 0) {
        // a terminated contract cannot get a reading any more, and a move-out needs its final invoice: bill, but say so
        const billed = includeMissingReadings || contract.status === "terminated" || Boolean(contractId);
        missingReadings.push({ roomCode: room.code, types, billed });
        if (!billed) continue;
      }
    }
    let items: DraftInvoiceItem[];
    try {
      items = buildInvoiceDraftItems({
        contract,
        period,
        // people living there during the billed month: joined by its last day and still there, or left on/after its
        // first day (a contract terminated mid-month sets left_at on everyone — its final invoice covers all of them)
        occupants: Math.max(
          1,
          links.filter(
            (l) => l.contract_id === contract.id && (!l.joined_at || l.joined_at <= monthEnd) && (!l.left_at || l.left_at >= period),
          ).length,
        ),
        readings: roomReadings,
        meters,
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
    const res = r.data as { created?: boolean; invoice_id?: string } | null;
    if (res?.invoice_id) invoiceIds.push(res.invoice_id);
    if (res?.created) created++;
    else skipped++;
  }
  if (failures.length > 0) {
    return fail(
      "CONFLICT",
      `Đã tạo ${created} hóa đơn, bỏ qua ${skipped}; ${failures.length} hợp đồng lỗi: ${failures.slice(0, 3).join("; ")}`,
    );
  }
  return ok({ created, skipped, invoiceIds, missingReadings, unconfirmed, lapsed });
}

export async function issueInvoice(c: Client, ownerId: string, input: { invoiceId: string; dueDate: string }): Promise<ActionResult<Id>> {
  void ownerId;
  const p = parse(issueInvoiceSchema, input);
  if (!p.ok) return p.error;
  return idResult(c.rpc("issue_invoice", { p_invoice_id: p.data.invoiceId, p_due_date: p.data.dueDate }));
}

export interface IssueInvoicesResult {
  issued: number;
  /** invoices that could not be issued, with the reason */
  failed: Array<{ invoiceNo: string; message: string }>;
}

/** Issues drafts one by one through issue_invoice() (each keeps its own checks and notices); due = today + the contract's days. */
export async function issueInvoices(c: Client, ownerId: string, input: { invoiceIds: string[] }): Promise<ActionResult<IssueInvoicesResult>> {
  const p = parse(issueInvoicesSchema, input);
  if (!p.ok) return p.error;
  let drafts: Pick<Invoice, "id" | "invoice_no" | "contract_id">[];
  let days: Map<string, number>;
  try {
    drafts = await manyAllIn<Pick<Invoice, "id" | "invoice_no" | "contract_id">>(
      [...new Set(p.data.invoiceIds)],
      (chunk) => c.from("invoices").select("id, invoice_no, contract_id").eq("owner_id", ownerId).eq("status", "draft").in("id", chunk).order("id"),
      "hóa đơn",
    );
    const contracts = await manyAllIn<Pick<RentalContract, "id" | "payment_due_days">>(
      [...new Set(drafts.map((d) => d.contract_id))],
      (chunk) => c.from("rental_contracts").select("id, payment_due_days").eq("owner_id", ownerId).in("id", chunk).order("id"),
      "hợp đồng",
    );
    days = new Map(contracts.map((x) => [x.id, Number(x.payment_due_days)]));
  } catch (e) {
    if (e instanceof DataSourceError) return fromPostgrestError((e.cause ?? { code: e.code }) as { code?: string; message?: string });
    throw e;
  }
  const today = todayVN();
  let issued = 0;
  const failed: IssueInvoicesResult["failed"] = [];
  for (let i = 0; i < drafts.length; i += 5) {
    const batch = drafts.slice(i, i + 5);
    const results = await Promise.all(
      batch.map((d) => run(c.rpc("issue_invoice", { p_invoice_id: d.id, p_due_date: addDays(today, days.get(d.contract_id) ?? 5) }))),
    );
    results.forEach((r, n) => {
      if (r.ok) issued++;
      else failed.push({ invoiceNo: batch[n]!.invoice_no, message: r.error.error.message });
    });
  }
  return ok({ issued, failed });
}

/** Replaces the hand-typed lines and the discount of a draft; the database recomputes the totals. */
export async function updateDraftInvoice(c: Client, ownerId: string, input: DraftInvoiceEditInput): Promise<ActionResult<Id>> {
  void ownerId;
  const p = parse(draftInvoiceEditSchema, input);
  if (!p.ok) return p.error;
  return idResult(
    c.rpc("update_draft_invoice", {
      p_invoice_id: p.data.invoiceId,
      p_extras: p.data.extras,
      p_discount_amount: p.data.discountAmount,
      p_discount_reason: p.data.discountReason,
    }),
  );
}

export async function voidInvoice(c: Client, ownerId: string, input: { invoiceId: string; reason: string }): Promise<ActionResult<Id>> {
  void ownerId;
  const p = parse(voidInvoiceSchema, input);
  if (!p.ok) return p.error;
  return idResult(c.rpc("void_invoice", { p_invoice_id: p.data.invoiceId, p_reason: p.data.reason }));
}

// ── payments ───────────────────────────────────────────────────────────────
/** Money the landlord received by hand or saw in their account. Calls apply_payment() — idempotent on idempotencyKey. */
export async function recordCashPayment(c: Client, ownerId: string, input: CashPaymentInput): Promise<ActionResult<Id>> {
  void ownerId;
  const p = parse(cashPaymentSchema, input);
  if (!p.ok) return p.error;
  const r = await run(
    c.rpc("apply_payment", {
      p_invoice_id: p.data.invoiceId,
      p_amount: p.data.amount,
      p_method: p.data.method,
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

/** Tells the platform admins; the plan itself is only changed by them. */
export async function requestPlanChange(c: Client, input: { planCode: string }): Promise<ActionResult<{ planCode: string }>> {
  const p = parse(planChangeSchema, input);
  if (!p.ok) return p.error;
  const r = await run(c.rpc("request_plan_change", { p_plan_code: p.data.planCode }));
  return r.ok ? ok({ planCode: p.data.planCode }) : r.error;
}

/** Registers the caller's own SePay key. The raw key stays with the caller; only its sha256 hex is sent here. */
export async function saveSepayKey(c: Client, input: { keyHash: string; last4: string }): Promise<ActionResult<{ last4: string }>> {
  if (!/^[0-9a-f]{64}$/.test(input.keyHash) || !/^[A-Za-z0-9_-]{4}$/.test(input.last4)) return fail("VALIDATION_ERROR", "Khóa không hợp lệ.");
  const r = await run(c.rpc("save_sepay_key", { p_key_hash: input.keyHash, p_last4: input.last4 }));
  return r.ok ? ok({ last4: input.last4 }) : r.error;
}

export async function deleteSepayKey(c: Client): Promise<ActionResult<null>> {
  const r = await run(c.rpc("delete_sepay_key"));
  return r.ok ? ok(null) : r.error;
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
    status?: Exclude<MaintenanceStatus, "open">;
    assignedEmployeeId?: string | null;
    costAmount?: number | null;
    note?: string | null;
  },
): Promise<ActionResult<Id>> {
  const p = parse(maintenanceUpdateSchema, input);
  if (!p.ok) return p.error;
  const d = p.data;
  // only what was sent is written: an omitted field keeps its stored value
  const patch: Record<string, unknown> = {};
  if (d.status !== undefined) patch.status = d.status;
  if (d.assignedEmployeeId !== undefined) patch.assigned_employee_id = d.assignedEmployeeId;
  if (d.costAmount !== undefined) patch.cost_amount = d.costAmount;
  if (d.status === "resolved" || d.status === "closed") patch.resolved_at = new Date().toISOString();
  if (d.note !== undefined) patch.resolution_note = d.note || null;
  if (Object.keys(patch).length === 0) return fail("VALIDATION_ERROR", "Bạn chưa thay đổi gì.");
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

export interface InvitationPreview {
  ownerName: string;
  role: "MANAGER" | "STAFF";
  fullName: string;
  email: string;
  propertyNames: string[];
}

/** What the personal invitation link shows before signing in; null = accepted, cancelled or never existed. */
export async function invitationPreview(c: Client, employeeId: string): Promise<ActionResult<InvitationPreview | null>> {
  const r = await run(c.rpc("invitation_preview", { p_invitation_id: employeeId }));
  if (!r.ok) return r.error;
  const x = ((r.data ?? []) as Array<{ owner_name: string; role: "MANAGER" | "STAFF"; full_name: string; email: string; property_names: string[] | null }>)[0];
  return ok(x ? { ownerName: x.owner_name, role: x.role, fullName: x.full_name, email: x.email, propertyNames: x.property_names ?? [] } : null);
}

/** The landlord corrects a mistyped email while the invitation is still open (the link stays the same). */
export async function updateInvitedEmail(c: Client, input: InvitedEmailInput): Promise<ActionResult<Id>> {
  const p = parse(invitedEmailSchema, input);
  if (!p.ok) return p.error;
  return idResult(c.rpc("update_invited_email", { p_employee_id: p.data.employeeId, p_email: p.data.email }));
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

/** This browser / phone receives push notifications for the signed-in person (the DB takes the user from the session). */
export async function savePushDevice(c: Client, input: PushDeviceInput): Promise<ActionResult<Id>> {
  const p = parse(pushDeviceSchema, input);
  if (!p.ok) return p.error;
  return idResult(c.rpc("save_push_subscription", { p_endpoint: p.data.endpoint, p_p256dh: p.data.p256dh, p_auth: p.data.auth }));
}

/** The installed mobile app receives push notifications for the signed-in renter. */
export async function saveAppPushToken(c: Client, token: string): Promise<ActionResult<Id>> {
  const p = parse(expoPushTokenSchema, token);
  if (!p.ok) return p.error;
  return idResult(c.rpc("save_push_subscription", { p_endpoint: p.data, p_p256dh: null, p_auth: null }));
}

/** Own devices only (RLS). Already gone counts as done. */
export async function removePushDevice(c: Client, endpoint: string): Promise<ActionResult<null>> {
  const r = await run(c.from("push_subscriptions").delete().eq("endpoint", endpoint).select("id"));
  return r.ok ? ok(null) : r.error;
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
export * from "./room-batch";
export * from "./room-lifecycle";
export * from "./move-out";
export * from "./supplementary";
export * from "./handover";
export * from "./contract-docs";
export * from "./amendments";
export * from "./privacy";
export * from "./fire-safety";
export * from "./vacancy";
export * from "./expenses";
