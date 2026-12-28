/**
 * Writes for the renter portal (contract requests, repair ratings) and the platform admin (owner lock, plans).
 * Same contract as ./index.ts: Zod re-validation → session-bound client (RLS) or a DB function that re-checks the caller →
 * ActionResult (never throws). Nothing about ownership is taken from input: the DB functions derive owner / tenant /
 * contract from auth.uid(); plan writes rely on the SUPER_ADMIN RLS policies.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActionResult, AppErrorShape, ErrorCode } from "@smarthost/types";
import {
  contractRequestInputSchema,
  contractRequestResponseSchema,
  maintenanceRatingSchema,
  ownerLockSchema,
  ownerPlanSchema,
  subscriptionPlanInputSchema,
  subscriptionPlanUpdateSchema,
  type ContractRequestInput,
  type MaintenanceRatingInput,
  type OwnerLockInput,
  type OwnerPlanInput,
  type SubscriptionPlanInput,
  type SubscriptionPlanUpdateInput,
} from "@smarthost/schemas";
import { fail, fromPostgrestError, ok } from "../errors";

type Client = SupabaseClient;
type Id = { id: string };
type PgError = { code?: string; message?: string } | null;

/** Business codes raised by migrations 20261216000500 … 0800 (errcode P0001, message = CODE). */
const CODES: Record<string, [ErrorCode, string]> = {
  CONTRACT_NOT_FOUND: ["NOT_FOUND", "Không tìm thấy hợp đồng của bạn."],
  CONTRACT_REQUEST_PENDING: ["CONFLICT", "Bạn đã gửi yêu cầu này và đang chờ chủ nhà phản hồi."],
  CONTRACT_REQUEST_NOT_FOUND: ["NOT_FOUND", "Không tìm thấy yêu cầu."],
  INVALID_DATE: ["VALIDATION_ERROR", "Ngày chưa hợp lệ: gia hạn phải sau ngày hết hạn hiện tại, chuyển đi không được ở quá khứ."],
  MAINTENANCE_NOT_FOUND: ["NOT_FOUND", "Không tìm thấy yêu cầu sửa chữa của bạn."],
  MAINTENANCE_NOT_COMPLETED: ["CONFLICT", "Chỉ đánh giá được khi việc sửa chữa đã xong."],
  MAINTENANCE_ALREADY_RATED: ["CONFLICT", "Bạn đã đánh giá yêu cầu này rồi."],
  OWNER_NOT_FOUND: ["NOT_FOUND", "Không tìm thấy tài khoản chủ nhà."],
  PLAN_NOT_FOUND: ["NOT_FOUND", "Gói này không còn mở. Chọn gói khác."],
};

/** DB error → user-safe error. Raw DB messages never reach the UI. */
export function mapPortalAdminError(error: PgError): { ok: false; error: AppErrorShape } {
  const msg = error?.message ?? "";
  const hit = Object.keys(CODES).find((k) => msg.includes(k));
  if (hit) {
    const [code, message] = CODES[hit] as [ErrorCode, string];
    return fail(code, message);
  }
  return fromPostgrestError(error);
}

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

async function idOf(q: PromiseLike<{ data: unknown; error: PgError }>, notFound = "Không tìm thấy dữ liệu hoặc bạn không có quyền."): Promise<ActionResult<Id>> {
  const { data, error } = await q;
  if (error) return mapPortalAdminError(error);
  if (!data) return fail("NOT_FOUND", notFound);
  return ok({ id: typeof data === "string" ? data : String((data as { id: unknown }).id) });
}

// ── renter ─────────────────────────────────────────────────────────────────
/** Renter files a renewal / move-out request. Owner, tenant and contract membership are checked in the DB function. */
export async function createContractRequest(c: Client, input: ContractRequestInput): Promise<ActionResult<Id>> {
  const p = parse(contractRequestInputSchema, input);
  if (!p.ok) return p.error;
  return idOf(
    c.rpc("create_contract_request", {
      p_contract_id: p.data.contractId,
      p_type: p.data.type,
      p_desired_date: p.data.desiredDate,
      p_note: p.data.note,
    }),
  );
}

/** Owner/manager answers a renter request (owner-side UI not built yet; the function re-checks OWNER/MANAGER). */
export async function respondContractRequest(
  c: Client,
  input: { requestId: string; decision: "accepted" | "declined"; note?: string | null },
): Promise<ActionResult<Id>> {
  const p = parse(contractRequestResponseSchema, { ...input, note: input.note ?? undefined });
  if (!p.ok) return p.error;
  return idOf(c.rpc("respond_contract_request", { p_request_id: p.data.requestId, p_decision: p.data.decision, p_note: p.data.note }));
}

/** Only the renter the repair belongs to, only once, only when resolved/closed — enforced by rate_maintenance_request(). */
export async function rateMaintenanceRequest(c: Client, input: MaintenanceRatingInput): Promise<ActionResult<Id>> {
  const p = parse(maintenanceRatingSchema, input);
  if (!p.ok) return p.error;
  return idOf(c.rpc("rate_maintenance_request", { p_request_id: p.data.requestId, p_rating: p.data.rating, p_comment: p.data.comment }));
}

// ── platform admin ─────────────────────────────────────────────────────────
/** SUPER_ADMIN only (checked in the DB function); writes audit_logs; never deletes data. */
export async function setOwnerLock(c: Client, input: OwnerLockInput): Promise<ActionResult<Id>> {
  const p = parse(ownerLockSchema, input);
  if (!p.ok) return p.error;
  return idOf(c.rpc("admin_set_owner_lock", { p_owner_id: p.data.ownerId, p_locked: p.data.locked, p_reason: p.data.reason }));
}

/** SUPER_ADMIN only (checked in the DB function): closes the live subscription, opens a new one, writes audit_logs, notifies the owner. */
export async function setOwnerPlan(c: Client, input: OwnerPlanInput): Promise<ActionResult<Id>> {
  const p = parse(ownerPlanSchema, input);
  if (!p.ok) return p.error;
  return idOf(c.rpc("admin_set_owner_plan", { p_owner_id: p.data.ownerId, p_plan_id: p.data.planId, p_months: p.data.months, p_reason: p.data.reason }));
}

function planRow(d: Omit<ReturnType<typeof subscriptionPlanInputSchema.parse>, "code">) {
  return {
    name: d.name,
    description: d.description,
    price_monthly_amount: d.priceMonthlyAmount,
    price_yearly_amount: d.priceYearlyAmount,
    max_properties: d.maxProperties,
    max_rooms: d.maxRooms,
    max_employees: d.maxEmployees,
    ai_monthly_quota: d.aiMonthlyQuota,
    features: d.features,
    is_active: d.isActive,
    sort_order: d.sortOrder,
  };
}

/** SUPER_ADMIN only — RLS plans_admin_insert; the audit trigger records the change. */
export async function createSubscriptionPlan(c: Client, input: SubscriptionPlanInput): Promise<ActionResult<Id>> {
  const p = parse(subscriptionPlanInputSchema, input);
  if (!p.ok) return p.error;
  const { data, error } = await c.from("subscription_plans").insert({ code: p.data.code, ...planRow(p.data) }).select("id").single();
  if (error?.code === "23505") return fail("CONFLICT", "Mã gói đã tồn tại.", { code: ["Mã gói đã tồn tại"] });
  return idOf(Promise.resolve({ data, error }));
}

/** SUPER_ADMIN only — RLS plans_admin_update (0 rows for anyone else → NOT_FOUND). The code is not editable. */
export async function updateSubscriptionPlan(c: Client, input: SubscriptionPlanUpdateInput): Promise<ActionResult<Id>> {
  const p = parse(subscriptionPlanUpdateSchema, input);
  if (!p.ok) return p.error;
  return idOf(
    c.from("subscription_plans").update(planRow(p.data.data)).eq("id", p.data.planId).select("id").maybeSingle(),
    "Không tìm thấy gói dịch vụ hoặc bạn không có quyền.",
  );
}
