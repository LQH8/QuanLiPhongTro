"use server";

import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { mutations, fail, fromPostgrestError } from "@smarthost/api-client";
import {
  buildingInputSchema,
  buildingUpdateSchema,
  cashPaymentSchema,
  confirmReadingsSchema,
  contractInputSchema,
  draftInvoiceEditSchema,
  employeeIdSchema,
  employeeInviteSchema,
  employeeUpdateSchema,
  invitedEmailSchema,
  fireSafetySchema,
  generateInvoicesSchema,
  issueInvoiceSchema,
  issueInvoicesSchema,
  maintenanceUpdateSchema,
  ownerVerificationSchema,
  moveOutExtraSchema,
  planChangeSchema,
  supplementaryInvoiceSchema,
  propertyInputSchema,
  propertyUpdateSchema,
  reversePaymentSchema,
  roomCreateSchema,
  roomQrCreateSchema,
  roomQrRevokeSchema,
  roomStatusUpdateSchema,
  roomUpdateSchema,
  tenantInputSchema,
  tenantInviteSchema,
  tenantUpdateSchema,
  terminateContractSchema,
  utilityReadingInputSchema,
  voidInvoiceSchema,
} from "@smarthost/schemas";
import type { ActionResult } from "@smarthost/types";
import { isDemoMode, serverEnv } from "@/lib/env";
import { getSessionUser } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { can, type DraftInvoiceItem } from "@smarthost/shared";
import { urlQrDataUrl } from "./qr";
import { guardedAction, requireOwnerId } from "./action";
import { hashIdNumber } from "./crypto";

type Id = { id: string };

function done<T>(paths: string[]) {
  return (result: ActionResult<T>): ActionResult<T> => {
    if (result.ok) paths.forEach((p) => revalidatePath(p));
    return result;
  };
}

export async function createPropertyAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "property.manage", schema: propertyInputSchema, input }, ({ user, supabase }, raw) =>
    mutations.createProperty(supabase, requireOwnerId(user), raw).then(done(["/dashboard/properties"])),
  );
}

export async function updatePropertyAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "property.manage", schema: propertyUpdateSchema, input }, ({ user, supabase }, raw) =>
    mutations
      .updateProperty(supabase, requireOwnerId(user), raw.propertyId, raw.data)
      .then(done(["/dashboard/properties", "/dashboard/buildings"])),
  );
}

export async function saveFireSafetyAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "property.manage", schema: fireSafetySchema, input }, ({ user, supabase }, raw) =>
    mutations.saveFireSafetyChecklist(supabase, requireOwnerId(user), raw).then(done(["/dashboard/properties"])),
  );
}

export async function archivePropertyAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "property.manage", schema: z.object({ propertyId: z.string().uuid() }), input }, ({ user, supabase }, raw) =>
    mutations.archiveProperty(supabase, requireOwnerId(user), raw.propertyId).then(done(["/dashboard/properties"])),
  );
}

export async function restorePropertyAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "property.manage", schema: z.object({ propertyId: z.string().uuid() }), input }, ({ user, supabase }, raw) =>
    mutations.restoreProperty(supabase, requireOwnerId(user), raw.propertyId).then(done(["/dashboard/properties"])),
  );
}

export async function createBuildingAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "property.manage", schema: buildingInputSchema, input }, ({ user, supabase }, raw) =>
    mutations.createBuilding(supabase, requireOwnerId(user), raw).then(done(["/dashboard/buildings"])),
  );
}

export async function updateBuildingAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "property.manage", schema: buildingUpdateSchema, input }, ({ user, supabase }, raw) =>
    mutations.updateBuilding(supabase, requireOwnerId(user), raw).then(done(["/dashboard/buildings", "/dashboard/rooms"])),
  );
}

export async function createRoomAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "room.manage", schema: roomCreateSchema, input }, ({ user, supabase }, raw) =>
    mutations.createRoom(supabase, requireOwnerId(user), raw).then(done(["/dashboard/rooms", "/dashboard"])),
  );
}

/** Edits room details. Building/property stay fixed (contract & invoice history); the floor must be in the same building (DB FK). */
export async function updateRoomAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "room.manage", schema: roomUpdateSchema, input }, ({ user, supabase }, raw, parsed) =>
    mutations
      .updateRoom(supabase, requireOwnerId(user), parsed.roomId, raw.data)
      .then(done(["/dashboard/rooms", `/dashboard/rooms/${parsed.roomId}`, "/dashboard"])),
  );
}

export async function updateRoomStatusAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "room.manage", schema: roomStatusUpdateSchema, input }, ({ user, supabase }, _raw, parsed) =>
    mutations.updateRoomStatus(supabase, requireOwnerId(user), parsed).then(done(["/dashboard/rooms", `/dashboard/rooms/${parsed.roomId}`])),
  );
}

export async function createTenantAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "tenant.manage", schema: tenantInputSchema, input }, async ({ user, supabase }, raw, parsed) => {
    if (parsed.idNumber && !serverEnv().ID_NUMBER_HMAC_KEY) {
      return fail("NOT_CONFIGURED", "Chưa cấu hình khóa mã hóa CCCD (ID_NUMBER_HMAC_KEY) — không thể lưu số CCCD.");
    }
    return mutations.createTenant(supabase, requireOwnerId(user), raw, { hashIdNumber }).then(done(["/dashboard/tenants", "/dashboard/contracts"]));
  });
}

/** Edits a renter. An empty CCCD field keeps the stored hash/last4; a new number needs consent + the HMAC key. */
export async function updateTenantAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "tenant.manage", schema: tenantUpdateSchema, input }, async ({ user, supabase }, raw, parsed) => {
    if (parsed.data.idNumber && !serverEnv().ID_NUMBER_HMAC_KEY) {
      return fail("NOT_CONFIGURED", "Chưa cấu hình khóa mã hóa CCCD (ID_NUMBER_HMAC_KEY) — không thể lưu số CCCD.");
    }
    return mutations
      .updateTenant(supabase, requireOwnerId(user), parsed.tenantId, raw.data, { hashIdNumber })
      .then(done(["/dashboard/tenants"]));
  });
}

/**
 * Invites a renter to use the portal/app: stores a pending invitation for this email (DB: invite_tenant_account —
 * OWNER/MANAGER of that tenant only, never reveals whether the email is registered). The renter signs up or signs in
 * with that email and accepts it under "Lời mời". No email is sent from here; the owner shares the returned link.
 */
export async function inviteTenantAccountAction(input: unknown): Promise<ActionResult<{ id: string; joinUrl: string }>> {
  return guardedAction({ capability: "tenant.manage", schema: tenantInviteSchema, input }, async ({ user, supabase }, _raw, parsed) => {
    const r = await mutations.inviteTenantAccount(supabase, requireOwnerId(user), { tenantId: parsed.tenantId, email: parsed.email });
    if (!r.ok) return r;
    revalidatePath("/dashboard/tenants");
    return { ok: true, data: { id: r.data.id, joinUrl: `${await requestOrigin()}/invitations` } };
  });
}

export async function createContractAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "contract.manage", schema: contractInputSchema, input }, ({ user, supabase }, raw) =>
    mutations.createContract(supabase, requireOwnerId(user), raw).then(done(["/dashboard/contracts", "/dashboard/rooms"])),
  );
}

export async function recordUtilityReadingAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "utility.record", schema: utilityReadingInputSchema, input }, ({ user, supabase }, raw) =>
    mutations.upsertUtilityReading(supabase, requireOwnerId(user), raw).then(done(["/dashboard/utilities"])),
  );
}

export async function generateInvoicesAction(input: unknown): Promise<ActionResult<mutations.GenerateInvoicesResult>> {
  return guardedAction({ capability: "invoice.manage", schema: generateInvoicesSchema, input }, ({ user, supabase }, _raw, parsed) =>
    mutations.generateInvoices(supabase, requireOwnerId(user), parsed).then(done(["/dashboard/invoices"])),
  );
}

export async function confirmReadingsAction(input: unknown): Promise<ActionResult<{ confirmed: number; changed: number }>> {
  return guardedAction({ capability: "invoice.manage", schema: confirmReadingsSchema, input }, ({ user, supabase }, _raw, parsed) =>
    mutations.confirmReadings(supabase, requireOwnerId(user), parsed).then(done(["/dashboard/utilities"])),
  );
}

export async function issueInvoicesAction(input: unknown): Promise<ActionResult<mutations.IssueInvoicesResult>> {
  return guardedAction({ capability: "invoice.manage", schema: issueInvoicesSchema, input }, ({ user, supabase }, _raw, parsed) =>
    mutations.issueInvoices(supabase, requireOwnerId(user), parsed).then(done(["/dashboard/invoices"])),
  );
}

export async function issueInvoiceAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "invoice.manage", schema: issueInvoiceSchema, input }, ({ user, supabase }, _raw, parsed) =>
    mutations.issueInvoice(supabase, requireOwnerId(user), parsed).then(done(["/dashboard/invoices", `/dashboard/invoices/${parsed.invoiceId}`])),
  );
}

export async function updateDraftInvoiceAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "invoice.manage", schema: draftInvoiceEditSchema, input }, ({ user, supabase }, raw, parsed) =>
    mutations.updateDraftInvoice(supabase, requireOwnerId(user), raw).then(done(["/dashboard/invoices", `/dashboard/invoices/${parsed.invoiceId}`])),
  );
}

/** Electricity / water used after the sent invoice's reading, up to the move-out day (read-only). */
export async function moveOutExtraUsageAction(input: unknown): Promise<ActionResult<DraftInvoiceItem[]>> {
  return guardedAction({ capability: "invoice.manage", schema: moveOutExtraSchema, input }, ({ user, supabase }, _raw, parsed) =>
    mutations.moveOutExtraUsage(supabase, requireOwnerId(user), parsed),
  );
}

export async function createSupplementaryInvoiceAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "invoice.manage", schema: supplementaryInvoiceSchema, input }, ({ user, supabase }, raw) =>
    mutations.createSupplementaryInvoice(supabase, requireOwnerId(user), raw).then(done(["/dashboard/invoices"])),
  );
}

export async function requestPlanChangeAction(input: unknown): Promise<ActionResult<{ planCode: string }>> {
  return guardedAction({ capability: (u) => u.roles.includes("OWNER"), schema: planChangeSchema, input }, ({ supabase }, raw) =>
    mutations.requestPlanChange(supabase, raw),
  );
}

/** A new SePay key for this landlord. The raw key exists only in this response; an earlier key stops working at once. */
export async function createSepayKeyAction(): Promise<ActionResult<{ key: string }>> {
  return guardedAction({ capability: (u) => u.roles.includes("OWNER"), schema: z.object({}), input: {} }, async ({ supabase }) => {
    const key = randomBytes(32).toString("base64url");
    const saved = await mutations.saveSepayKey(supabase, { keyHash: createHash("sha256").update(key).digest("hex"), last4: key.slice(-4) });
    if (!saved.ok) return saved;
    revalidatePath("/dashboard/settings");
    return { ok: true, data: { key } };
  });
}

export async function deleteSepayKeyAction(): Promise<ActionResult<null>> {
  return guardedAction({ capability: (u) => u.roles.includes("OWNER"), schema: z.object({}), input: {} }, ({ supabase }) =>
    mutations.deleteSepayKey(supabase).then(done(["/dashboard/settings"])),
  );
}

export async function voidInvoiceAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "invoice.manage", schema: voidInvoiceSchema, input }, ({ user, supabase }, _raw, parsed) =>
    mutations.voidInvoice(supabase, requireOwnerId(user), parsed).then(done(["/dashboard/invoices", `/dashboard/invoices/${parsed.invoiceId}`])),
  );
}

/** Thanh lý hợp đồng (terminate_rental_contract re-checks role + state; the contract row is kept). */
export async function terminateContractAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "contract.manage", schema: terminateContractSchema, input }, ({ user, supabase }, _raw, parsed) =>
    mutations.terminateContract(supabase, requireOwnerId(user), parsed).then(done(["/dashboard/contracts", "/dashboard/rooms", "/dashboard"])),
  );
}

export async function reversePaymentAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "payment.record", schema: reversePaymentSchema, input }, ({ user, supabase }, _raw, parsed) =>
    mutations.reversePayment(supabase, requireOwnerId(user), parsed).then(done(["/dashboard/payments", "/dashboard/invoices", "/dashboard"])),
  );
}

export async function recordCashPaymentAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "payment.record", schema: cashPaymentSchema, input }, ({ user, supabase }, raw, parsed) =>
    mutations.recordCashPayment(supabase, requireOwnerId(user), raw).then(done(["/dashboard/payments", `/dashboard/invoices/${parsed.invoiceId}`])),
  );
}

export async function updateMaintenanceAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "maintenance.manage", schema: maintenanceUpdateSchema, input }, ({ user, supabase }, _raw, parsed) =>
    mutations.updateMaintenanceRequest(supabase, requireOwnerId(user), parsed).then(done(["/dashboard/maintenance"])),
  );
}

export async function inviteEmployeeAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "employee.manage", schema: employeeInviteSchema, input }, ({ user, supabase }, raw) =>
    mutations.inviteEmployee(supabase, requireOwnerId(user), raw).then(done(["/dashboard/employees"])),
  );
}

export async function updateEmployeeAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "employee.manage", schema: employeeUpdateSchema, input }, ({ user, supabase }, raw) =>
    // the repair pages show who is assigned
    mutations.updateEmployee(supabase, requireOwnerId(user), raw).then(done(["/dashboard/employees", "/dashboard/maintenance", "/dashboard"])),
  );
}

/** Mistyped email on an invitation nobody accepted yet (the DB checks owner and state). */
export async function updateInvitedEmailAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "employee.manage", schema: invitedEmailSchema, input }, ({ supabase }, raw) =>
    mutations.updateInvitedEmail(supabase, raw).then(done(["/dashboard/employees"])),
  );
}

export async function cancelEmployeeInviteAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "employee.manage", schema: employeeIdSchema, input }, ({ user, supabase }, raw) =>
    mutations.cancelEmployeeInvite(supabase, requireOwnerId(user), raw).then(done(["/dashboard/employees"])),
  );
}

/**
 * Owner verification (OWNER only — not managers). Files were uploaded by the browser straight into the private
 * `verification-documents` bucket under `{ownerId}/verification/…` (storage RLS: only that owner can write there);
 * the mutation re-checks every path's first segment before inserting the pending request.
 */
export async function submitOwnerVerificationAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction(
    { capability: (u) => u.roles.includes("OWNER"), schema: ownerVerificationSchema, input },
    ({ user, supabase }, raw) =>
      mutations.submitOwnerVerification(supabase, requireOwnerId(user), raw).then(done(["/dashboard/settings", "/admin/verifications"])),
  );
}

const VERIFICATION_DOC_TTL_SECONDS = 60;

/**
 * Explicit "Xem giấy tờ" step for a verification document (never rendered inline). Allowed for the OWNER who submitted
 * it and for platform admins; RLS on owner_verifications + storage enforces the same, this re-checks (defense in depth).
 * Returns a 60-second signed URL to the private `verification-documents` object. Demo: no real files → `sample`.
 */
export async function openVerificationDocumentAction(input: unknown): Promise<ActionResult<{ url: string | null; sample: boolean }>> {
  const user = await getSessionUser();
  if (!user) return fail("UNAUTHENTICATED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
  const isAdmin = can(user.roles, "admin.view");
  if (!isAdmin && !user.roles.includes("OWNER")) return fail("FORBIDDEN", "Bạn không có quyền xem giấy tờ này.");
  const parsed = z.object({ verificationId: z.string().uuid(), index: z.number().int().min(0).max(5) }).safeParse(input);
  if (!parsed.success) return fail("VALIDATION_ERROR", "Dữ liệu chưa hợp lệ, vui lòng kiểm tra lại.");
  if (isDemoMode()) return { ok: true, data: { url: null, sample: true } };

  const supabase = await createSupabaseServerClient();
  if (!supabase) return fail("NOT_CONFIGURED", "Hệ thống chưa kết nối cơ sở dữ liệu.");
  const { data, error } = await supabase
    .from("owner_verifications")
    .select("owner_id, document_paths")
    .eq("id", parsed.data.verificationId)
    .maybeSingle<{ owner_id: string; document_paths: string[] }>();
  if (error) return fromPostgrestError(error);
  if (!data || (!isAdmin && data.owner_id !== user.id)) return fail("NOT_FOUND", "Không tìm thấy giấy tờ hoặc bạn không có quyền xem.");
  const path = data.document_paths[parsed.data.index];
  // the object must live under the submitting owner's folder (same rule as submitOwnerVerification)
  if (!path || path.split("/")[0] !== data.owner_id) return fail("NOT_FOUND", "Không tìm thấy giấy tờ hoặc bạn không có quyền xem.");
  const signed = await supabase.storage.from("verification-documents").createSignedUrl(path, VERIFICATION_DOC_TTL_SECONDS);
  if (signed.error || !signed.data?.signedUrl) return fail("EXTERNAL_SERVICE_ERROR", "Không mở được giấy tờ lúc này. Vui lòng thử lại.");
  return { ok: true, data: { url: signed.data.signedUrl, sample: false } };
}

async function requestOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/**
 * Creates a printable room QR: random 32-byte token → only sha256 stored (room_qr_codes) → QR of /r/<token>.
 * The raw token exists only in this response. Demo mode: returns a clearly labelled sample card, writes nothing.
 */
export async function createRoomQrAction(input: unknown): Promise<ActionResult<{ id: string | null; url: string; qr: string; sample: boolean }>> {
  const user = await getSessionUser();
  if (!user) return fail("UNAUTHENTICATED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
  if (!can(user.roles, "room.manage")) return fail("FORBIDDEN", "Bạn không có quyền thực hiện thao tác này.");
  const parsed = roomQrCreateSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_ERROR", "Dữ liệu chưa hợp lệ, vui lòng kiểm tra lại.");
  const origin = await requestOrigin();
  if (isDemoMode()) {
    const url = `${origin}/r/mau-demo`;
    const qr = await urlQrDataUrl(url);
    return qr ? { ok: true, data: { id: null, url, qr, sample: true } } : fail("INTERNAL_ERROR", "Không tạo được mã QR.");
  }
  return guardedAction({ capability: "room.manage", schema: roomQrCreateSchema, input }, async ({ user: u, supabase }, _raw, data) => {
    const token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const saved = await mutations.createRoomQrCode(supabase, requireOwnerId(u), { roomId: data.roomId, purpose: data.purpose, tokenHash });
    if (!saved.ok) return saved;
    const url = `${origin}/r/${token}`;
    const qr = await urlQrDataUrl(url);
    return qr ? { ok: true, data: { id: saved.data.id, url, qr, sample: false } } : fail("INTERNAL_ERROR", "Không tạo được mã QR.");
  });
}

/** Printed codes that were lost or replaced: /r/<token> answers "không hợp lệ" from now on. */
export async function revokeRoomQrAction(input: unknown): Promise<ActionResult<{ revoked: number }>> {
  return guardedAction({ capability: "room.manage", schema: roomQrRevokeSchema, input }, ({ user, supabase }, _raw, parsed) =>
    mutations.revokeRoomQrCodes(supabase, requireOwnerId(user), parsed),
  );
}
