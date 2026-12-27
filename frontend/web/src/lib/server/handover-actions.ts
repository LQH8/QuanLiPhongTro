"use server";

/**
 * Biên bản bàn giao (nhận / trả phòng) + quyết toán cọc. Writes go through guardedAction (session, capability `contract.manage`
 * = OWNER/MANAGER, Zod, demo read-only); the DB functions re-check access, state and file paths. Photos and signatures are
 * uploaded by the browser straight to the private `handover-files` bucket (storage RLS) and read back through short-lived
 * signed URLs from handoverFileUrlsAction.
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, mutations, ok } from "@smarthost/api-client";
import { completeHandoverSchema, saveHandoverSchema, settleDepositSchema } from "@smarthost/schemas";
import { can } from "@smarthost/shared";
import type { ActionResult, DepositSettlement } from "@smarthost/types";
import { getSessionUser } from "@/lib/auth/session";
import { getDataSource } from "@/lib/data";
import { isDemoMode } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { guardedAction, requireOwnerId } from "./action";

export type HandoverBundle = mutations.HandoverBundle;
export type HandoverReportView = mutations.HandoverReportView;
export type TenantHandover = mutations.TenantHandover;
export type LandlordContact = mutations.LandlordContact;

const PATHS = ["/dashboard/contracts", "/dashboard/invoices", "/dashboard/payments", "/dashboard/rooms", "/dashboard"];
const revalidate = <T,>(r: ActionResult<T>): ActionResult<T> => {
  if (r.ok) PATHS.forEach((p) => revalidatePath(p));
  return r;
};

const SIGNED_URL_TTL_SECONDS = 300;
const FILE_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|heic)$/;
const bundleSchema = z.object({ contractId: z.uuid() });
const filesSchema = z.object({ paths: z.array(z.string().max(200)).max(40) });

export async function handoverBundleAction(input: unknown): Promise<ActionResult<HandoverBundle>> {
  const user = await getSessionUser();
  if (!user) return fail("UNAUTHENTICATED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
  if (!can(user.roles, "contract.manage") || !user.ownerId) return fail("FORBIDDEN", "Bạn không có quyền thực hiện thao tác này.");
  const parsed = bundleSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_ERROR", "Hợp đồng không hợp lệ.");
  if (isDemoMode()) {
    // read-only sample data: the equipment and debts of the sample room, no reports (nothing can be signed in demo)
    const ds = await getDataSource();
    const contract = (await ds.listContracts(user.ownerId)).find((c) => c.id === parsed.data.contractId);
    if (!contract) return fail("NOT_FOUND", "Không tìm thấy hợp đồng.");
    const room = await ds.getRoom(user.ownerId, contract.room_id);
    const open = (room?.recentInvoices ?? []).filter(
      (i) => i.contract_id === contract.id && ["issued", "partially_paid", "overdue"].includes(i.status) && i.outstandingAmount > 0,
    );
    return ok({
      configured: true,
      contract: {
        id: contract.id,
        contractNo: contract.contract_no,
        roomId: contract.room_id,
        roomCode: contract.roomCode,
        status: contract.status,
        depositAmount: contract.deposit_amount,
        primaryTenantName: contract.primaryTenantName,
        startDate: contract.start_date,
        transferredTo: null,
      },
      roomMeters: {},
      assets: room?.assets ?? [],
      moveIn: null,
      moveOut: null,
      settlement: null,
      openInvoices: open.map((i) => ({ id: i.id, invoiceNo: i.invoice_no, dueDate: i.due_date, remaining: i.outstandingAmount })),
      draftInvoices: 0,
    });
  }
  const supabase = await createSupabaseServerClient();
  if (!supabase) return fail("NOT_CONFIGURED", "Hệ thống chưa kết nối cơ sở dữ liệu.");
  return mutations.getHandoverBundle(supabase, user.ownerId, parsed.data);
}

export async function saveHandoverAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardedAction({ capability: "contract.manage", schema: saveHandoverSchema, input }, ({ user, supabase }, raw) =>
    mutations.saveHandoverReport(supabase, requireOwnerId(user), raw).then(revalidate),
  );
}

export async function completeHandoverAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardedAction({ capability: "contract.manage", schema: completeHandoverSchema, input }, ({ user, supabase }, raw) =>
    mutations.completeHandoverReport(supabase, requireOwnerId(user), raw).then(revalidate),
  );
}

export async function settleDepositAction(input: unknown): Promise<ActionResult<DepositSettlement>> {
  return guardedAction({ capability: "contract.manage", schema: settleDepositSchema, input }, ({ user, supabase }, raw) =>
    mutations.settleDeposit(supabase, requireOwnerId(user), raw).then(revalidate),
  );
}

/**
 * Short-lived signed URLs for photos / signatures. Owner side: only files under the session owner's folder. Renter side:
 * storage RLS (can_read_handover_object) decides — a file of another contract simply gets no URL.
 */
export async function handoverFileUrlsAction(input: unknown): Promise<ActionResult<Record<string, string>>> {
  const user = await getSessionUser();
  if (!user) return fail("UNAUTHENTICATED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
  const parsed = filesSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_ERROR", "Danh sách ảnh không hợp lệ.");
  const isOwnerSide = can(user.roles, "contract.manage") && !!user.ownerId;
  const paths = [...new Set(parsed.data.paths)].filter(
    (p) => FILE_PATH.test(p) && (isOwnerSide ? p.startsWith(`${user.ownerId}/`) : user.roles.includes("TENANT")),
  );
  if (!paths.length || isDemoMode()) return ok({});
  const supabase = await createSupabaseServerClient();
  if (!supabase) return fail("NOT_CONFIGURED", "Hệ thống chưa kết nối cơ sở dữ liệu.");
  const signed = await supabase.storage.from("handover-files").createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);
  if (signed.error) return fail("EXTERNAL_SERVICE_ERROR", "Không mở được ảnh lúc này. Vui lòng thử lại.");
  const out: Record<string, string> = {};
  for (const s of signed.data ?? []) if (s.path && s.signedUrl && !s.error) out[s.path] = s.signedUrl;
  return ok(out);
}

/** Renter portal: who to call about each of the renter's own contracts (the DB returns nobody else's). */
export async function landlordContactsAction(): Promise<ActionResult<LandlordContact[]>> {
  const user = await getSessionUser();
  if (!user) return fail("UNAUTHENTICATED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
  if (!user.roles.includes("TENANT")) return fail("FORBIDDEN", "Bạn không có quyền thực hiện thao tác này.");
  if (isDemoMode()) return ok([]);
  const supabase = await createSupabaseServerClient();
  if (!supabase) return fail("NOT_CONFIGURED", "Hệ thống chưa kết nối cơ sở dữ liệu.");
  return mutations.landlordContacts(supabase);
}

/** Renter portal: the reports and settlement of the renter's own contracts (RLS). */
export async function tenantHandoversAction(): Promise<ActionResult<TenantHandover[]>> {
  const user = await getSessionUser();
  if (!user) return fail("UNAUTHENTICATED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
  if (!user.roles.includes("TENANT")) return fail("FORBIDDEN", "Bạn không có quyền thực hiện thao tác này.");
  if (isDemoMode()) return ok([]);
  const supabase = await createSupabaseServerClient();
  if (!supabase) return fail("NOT_CONFIGURED", "Hệ thống chưa kết nối cơ sở dữ liệu.");
  return mutations.getTenantHandovers(supabase);
}
