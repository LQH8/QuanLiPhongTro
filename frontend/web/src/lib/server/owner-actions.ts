"use server";

import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { mutations, fail } from "@smarthost/api-client";
import {
  buildingInputSchema,
  cashPaymentSchema,
  contractInputSchema,
  employeeInviteSchema,
  generateInvoicesSchema,
  issueInvoiceSchema,
  maintenanceUpdateSchema,
  propertyInputSchema,
  reversePaymentSchema,
  roomInputSchema,
  roomQrCreateSchema,
  roomStatusUpdateSchema,
  tenantInputSchema,
  terminateContractSchema,
  utilityReadingInputSchema,
  voidInvoiceSchema,
} from "@smarthost/schemas";
import type { ActionResult } from "@smarthost/types";
import { isDemoMode, serverEnv } from "@/lib/env";
import { getSessionUser } from "@/lib/auth/session";
import { can } from "@smarthost/shared";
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

export async function archivePropertyAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "property.manage", schema: z.object({ propertyId: z.string().uuid() }), input }, ({ user, supabase }, raw) =>
    mutations.archiveProperty(supabase, requireOwnerId(user), raw.propertyId).then(done(["/dashboard/properties"])),
  );
}

export async function createBuildingAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "property.manage", schema: buildingInputSchema, input }, ({ user, supabase }, raw) =>
    mutations.createBuilding(supabase, requireOwnerId(user), raw).then(done(["/dashboard/buildings"])),
  );
}

export async function createRoomAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "room.manage", schema: roomInputSchema, input }, ({ user, supabase }, raw) =>
    mutations.createRoom(supabase, requireOwnerId(user), raw).then(done(["/dashboard/rooms"])),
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
    return mutations.createTenant(supabase, requireOwnerId(user), raw, { hashIdNumber }).then(done(["/dashboard/tenants"]));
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

export async function generateInvoicesAction(input: unknown): Promise<ActionResult<{ created: number; skipped: number }>> {
  return guardedAction({ capability: "invoice.manage", schema: generateInvoicesSchema, input }, ({ user, supabase }, _raw, parsed) =>
    mutations.generateInvoices(supabase, requireOwnerId(user), parsed).then(done(["/dashboard/invoices"])),
  );
}

export async function issueInvoiceAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: "invoice.manage", schema: issueInvoiceSchema, input }, ({ user, supabase }, _raw, parsed) =>
    mutations.issueInvoice(supabase, requireOwnerId(user), parsed).then(done(["/dashboard/invoices", `/dashboard/invoices/${parsed.invoiceId}`])),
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
export async function createRoomQrAction(input: unknown): Promise<ActionResult<{ url: string; qr: string; sample: boolean }>> {
  const user = await getSessionUser();
  if (!user) return fail("UNAUTHENTICATED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
  if (!can(user.roles, "room.manage")) return fail("FORBIDDEN", "Bạn không có quyền thực hiện thao tác này.");
  const parsed = roomQrCreateSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_ERROR", "Dữ liệu chưa hợp lệ, vui lòng kiểm tra lại.");
  const origin = await requestOrigin();
  if (isDemoMode()) {
    const url = `${origin}/r/mau-demo`;
    const qr = await urlQrDataUrl(url);
    return qr ? { ok: true, data: { url, qr, sample: true } } : fail("INTERNAL_ERROR", "Không tạo được mã QR.");
  }
  return guardedAction({ capability: "room.manage", schema: roomQrCreateSchema, input }, async ({ user: u, supabase }, _raw, data) => {
    const token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const saved = await mutations.createRoomQrCode(supabase, requireOwnerId(u), { roomId: data.roomId, purpose: data.purpose, tokenHash });
    if (!saved.ok) return saved;
    const url = `${origin}/r/${token}`;
    const qr = await urlQrDataUrl(url);
    return qr ? { ok: true, data: { url, qr, sample: false } } : fail("INTERNAL_ERROR", "Không tạo được mã QR.");
  });
}
