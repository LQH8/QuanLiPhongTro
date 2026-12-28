/**
 * Owner operations (web server actions + mobile): manual SePay matching, contract renewal, employee lock,
 * first-run setup writes. Each mutation re-validates with @smarthost/schemas and calls ONE database function that
 * re-checks the caller's role and owner (SECURITY DEFINER, migrations 20261216000100 … 0400). `ownerId` comes from the
 * server-resolved session; the setup functions take it as p_owner_id and refuse any owner the caller cannot act for.
 * Money never moves here: matching applies the bank amount through the same core as apply_payment().
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActionResult } from "@smarthost/types";
import {
  bankAccountInputSchema,
  dismissWebhookEventSchema,
  employeeIdSchema,
  employeeLockSchema,
  employeeUpdateSchema,
  matchWebhookEventSchema,
  roomServicesSchema,
  setupRatesSchema,
  setupServicesSchema,
} from "@smarthost/schemas";
import { electricityCapPerKwh, electricityRateAboveCap, formatNumber } from "@smarthost/shared";
import { fail, fromPostgrestError, ok } from "../errors";

type Client = SupabaseClient;
type Id = { id: string };

interface SafeParser<T> {
  safeParse(input: unknown): { success: true; data: T } | { success: false; error: { issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }> } };
}

function parse<T>(schema: SafeParser<T>, input: unknown): { ok: true; data: T } | { ok: false; error: ReturnType<typeof fail> } {
  const r = schema.safeParse(input);
  if (r.success) return { ok: true, data: r.data };
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of r.error.issues) (fieldErrors[issue.path.map(String).join(".") || "_form"] ??= []).push(issue.message);
  return { ok: false, error: fail("VALIDATION_ERROR", r.error.issues[0]?.message ?? "Dữ liệu không hợp lệ.", fieldErrors) };
}

async function rpc<T>(c: Client, fn: string, args: Record<string, unknown>): Promise<{ ok: true; data: T } | { ok: false; error: ReturnType<typeof fail> }> {
  const { data, error } = await c.rpc(fn, args);
  if (error) return { ok: false, error: fromPostgrestError(error) };
  return { ok: true, data: data as T };
}

// ── manual SePay matching ──────────────────────────────────────────────────
/** Attach an unmatched bank transfer to an invoice of the same owner (OWNER/MANAGER). */
export async function matchWebhookEvent(c: Client, ownerId: string, input: unknown): Promise<ActionResult<{ paymentId: string; appliedAmount: number }>> {
  void ownerId; // the DB derives the owner from the event row and refuses other owners' invoices
  const p = parse(matchWebhookEventSchema, input);
  if (!p.ok) return p.error;
  const r = await rpc<{ id?: string | null; amount?: number | string | null } | null>(c, "match_webhook_event", {
    p_event_id: p.data.eventId,
    p_invoice_id: p.data.invoiceId,
    p_note: p.data.note,
  });
  if (!r.ok) return r.error;
  if (!r.data?.id) return fail("CONFLICT", "Không ghép được giao dịch vào hóa đơn này.");
  return ok({ paymentId: r.data.id, appliedAmount: Number(r.data.amount ?? 0) });
}

/** Mark a transfer that is not a rent payment as "Bỏ qua" (no money moves; reason audited). */
export async function dismissWebhookEvent(c: Client, ownerId: string, input: unknown): Promise<ActionResult<Id>> {
  void ownerId;
  const p = parse(dismissWebhookEventSchema, input);
  if (!p.ok) return p.error;
  const r = await rpc<string | null>(c, "dismiss_webhook_event", { p_event_id: p.data.eventId, p_reason: p.data.reason });
  if (!r.ok) return r.error;
  return r.data ? ok({ id: r.data }) : fail("NOT_FOUND", "Không tìm thấy giao dịch.");
}

// ── employee lock ──────────────────────────────────────────────────────────
export async function setEmployeeLocked(c: Client, ownerId: string, input: unknown): Promise<ActionResult<{ status: string }>> {
  void ownerId;
  const p = parse(employeeLockSchema, input);
  if (!p.ok) return p.error;
  const r = await rpc<string | null>(c, "set_employee_locked", {
    p_employee_id: p.data.employeeId,
    p_locked: p.data.locked,
    p_reason: p.data.reason ?? null,
  });
  if (!r.ok) return r.error;
  return r.data ? ok({ status: r.data }) : fail("NOT_FOUND", "Không tìm thấy nhân viên.");
}

/** OWNER only (DB): name, phone, role and the properties a STAFF member looks after. */
export async function updateEmployee(c: Client, ownerId: string, input: unknown): Promise<ActionResult<Id>> {
  void ownerId;
  const p = parse(employeeUpdateSchema, input);
  if (!p.ok) return p.error;
  const r = await rpc<string | null>(c, "update_employee", {
    p_employee_id: p.data.employeeId,
    p_full_name: p.data.fullName,
    p_phone: p.data.phone ?? null,
    p_role: p.data.role,
    p_property_ids: p.data.propertyIds,
  });
  if (!r.ok) return r.error;
  return r.data ? ok({ id: r.data }) : fail("NOT_FOUND", "Không tìm thấy nhân viên.");
}

/** Withdraw an invitation nobody accepted, so the same email can be invited again. */
export async function cancelEmployeeInvite(c: Client, ownerId: string, input: unknown): Promise<ActionResult<Id>> {
  void ownerId;
  const p = parse(employeeIdSchema, input);
  if (!p.ok) return p.error;
  const r = await rpc<string | null>(c, "cancel_employee_invite", { p_employee_id: p.data.employeeId });
  if (!r.ok) return r.error;
  return r.data ? ok({ id: r.data }) : fail("NOT_FOUND", "Không tìm thấy lời mời.");
}

/** Replace the services attached to one room (OWNER/MANAGER, checked by the DB). */
export async function saveRoomServices(c: Client, ownerId: string, input: unknown): Promise<ActionResult<{ count: number }>> {
  void ownerId;
  const p = parse(roomServicesSchema, input);
  if (!p.ok) return p.error;
  const r = await rpc<number>(c, "save_room_services", {
    p_room_id: p.data.roomId,
    p_services: p.data.services.map((s) => ({ service_id: s.serviceId, unit_price_amount: s.unitPriceAmount })),
  });
  if (!r.ok) return r.error;
  return ok({ count: Number(r.data ?? 0) });
}

// ── first-run setup ────────────────────────────────────────────────────────
/** Electricity + water rates from `effectiveFrom` (closes the previous rate of the same scope; history kept). */
export async function saveUtilityRates(c: Client, ownerId: string, input: unknown): Promise<ActionResult<{ ids: string[] }>> {
  const p = parse(setupRatesSchema, input);
  if (!p.ok) return p.error;
  const e = p.data.electricity;
  const elecRate = { pricing_model: e.pricingModel, unit_price_amount: e.unitPriceAmount ?? null, tiers: e.tiers ?? null };
  if (!p.data.ackAboveCap && electricityRateAboveCap(elecRate)) {
    const msg = `Giá điện cao hơn ${formatNumber(electricityCapPerKwh())} đ/kWh (bậc 3 giá bán lẻ điện sinh hoạt gồm VAT). Xác nhận nếu vẫn giữ giá này.`;
    return fail("VALIDATION_ERROR", msg, { ackAboveCap: [msg] });
  }
  const ids: string[] = [];
  // two calls, each atomic; re-running is safe (same scope + same start date updates in place)
  for (const type of ["electricity", "water"] as const) {
    const rate = p.data[type];
    const r = await rpc<string>(c, "set_utility_rate", {
      p_owner_id: ownerId,
      p_property_id: p.data.propertyId ?? null,
      p_utility_type: type,
      p_pricing_model: rate.pricingModel,
      p_unit_price_amount: rate.pricingModel === "flat" ? (rate.unitPriceAmount ?? null) : null,
      p_tiers: rate.pricingModel === "tiered" ? (rate.tiers ?? null) : null,
      p_effective_from: p.data.effectiveFrom,
    });
    if (!r.ok) return r.error;
    ids.push(r.data);
  }
  return ok({ ids });
}

export async function saveServices(c: Client, ownerId: string, input: unknown): Promise<ActionResult<{ count: number }>> {
  const p = parse(setupServicesSchema, input);
  if (!p.ok) return p.error;
  const r = await rpc<number>(c, "save_services", {
    p_owner_id: ownerId,
    p_services: p.data.services.map((s) => ({
      code: s.code,
      name: s.name,
      unit: s.unit,
      pricing_type: s.pricingType,
      unit_price_amount: s.unitPriceAmount,
      is_active: s.enabled,
    })),
    p_apply_to_all_rooms: p.data.applyToAllRooms,
  });
  if (!r.ok) return r.error;
  return ok({ count: Number(r.data ?? 0) });
}

/** OWNER only (DB). Returns the account id; the full account number is never echoed back. */
export async function saveBankAccount(c: Client, ownerId: string, input: unknown): Promise<ActionResult<Id>> {
  const p = parse(bankAccountInputSchema, input);
  if (!p.ok) return p.error;
  const r = await rpc<string | null>(c, "save_bank_account", {
    p_owner_id: ownerId,
    p_bank_bin: p.data.bankBin,
    p_bank_code: p.data.bankCode,
    p_bank_name: p.data.bankName,
    p_account_number: p.data.accountNumber,
    p_account_name: p.data.accountName,
    p_make_default: p.data.isDefault,
  });
  if (!r.ok) return r.error;
  return r.data ? ok({ id: r.data }) : fail("INTERNAL_ERROR", "Không lưu được tài khoản.");
}
