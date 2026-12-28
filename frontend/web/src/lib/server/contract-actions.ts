"use server";

/**
 * Trả phòng (quyết toán) + người ở ghép. Writes go through guardedAction (session, capability, Zod, demo read-only);
 * the info read has a demo fallback built from the read-only data source.
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, mutations, ok } from "@smarthost/api-client";
import { contractTenantChangeSchema, terminateContractSchema, transferContractSchema } from "@smarthost/schemas";
import { can, currentRent } from "@smarthost/shared";
import type { ActionResult } from "@smarthost/types";
import { getSessionUser } from "@/lib/auth/session";
import { getDataSource } from "@/lib/data";
import { isDemoMode } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { guardedAction, requireOwnerId } from "./action";

export type MoveOutInfo = mutations.MoveOutInfo;
export type MoveOutResult = mutations.MoveOutResult;
export type TransferResult = mutations.TransferResult;

const PATHS = ["/dashboard/contracts", "/dashboard/rooms", "/dashboard/invoices", "/dashboard/tenants", "/dashboard"];
const revalidate = <T,>(r: ActionResult<T>): ActionResult<T> => {
  if (r.ok) PATHS.forEach((p) => revalidatePath(p));
  return r;
};

const infoSchema = z.object({ contractId: z.uuid() });

export async function moveOutInfoAction(input: unknown): Promise<ActionResult<MoveOutInfo>> {
  const user = await getSessionUser();
  if (!user) return fail("UNAUTHENTICATED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
  if (!can(user.roles, "contract.manage") || !user.ownerId) return fail("FORBIDDEN", "Bạn không có quyền thực hiện thao tác này.");
  const parsed = infoSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_ERROR", "Hợp đồng không hợp lệ.");
  if (isDemoMode()) {
    const ds = await getDataSource();
    const contract = (await ds.listContracts(user.ownerId)).find((c) => c.id === parsed.data.contractId);
    if (!contract) return fail("NOT_FOUND", "Không tìm thấy hợp đồng.");
    const room = await ds.getRoom(user.ownerId, contract.room_id);
    const latest = (type: "electricity" | "water") => {
      const r = [...(room?.recentReadings ?? [])].filter((x) => x.utility_type === type).sort((a, b) => b.period.localeCompare(a.period))[0];
      return r ? { period: r.period, value: Number(r.current_value) } : undefined;
    };
    const open = (room?.recentInvoices ?? []).filter((i) => i.contract_id === contract.id && ["issued", "partially_paid", "overdue"].includes(i.status));
    const elec = latest("electricity");
    const water = latest("water");
    return ok({
      contractId: contract.id,
      contractNo: contract.contract_no,
      roomId: contract.room_id,
      roomCode: contract.roomCode,
      startDate: contract.start_date,
      endDate: contract.end_date,
      status: contract.status,
      rentAmount: currentRent(contract),
      depositAmount: contract.deposit_amount,
      noticeDays: contract.notice_days ?? 30,
      occupants: [
        { tenantId: contract.primary_tenant_id, fullName: contract.primaryTenantName, phone: contract.primaryTenantPhone, isPrimary: true, joinedAt: contract.start_date },
      ],
      lastReadings: { ...(elec ? { electricity: elec } : {}), ...(water ? { water } : {}) },
      open: { count: open.length, amount: open.reduce((s, i) => s + i.outstandingAmount, 0) },
      drafts: 0,
    });
  }
  const supabase = await createSupabaseServerClient();
  if (!supabase) return fail("NOT_CONFIGURED", "Hệ thống chưa kết nối cơ sở dữ liệu.");
  return mutations.moveOutInfo(supabase, user.ownerId, parsed.data);
}

export async function settleMoveOutAction(input: unknown): Promise<ActionResult<MoveOutResult>> {
  return guardedAction({ capability: "contract.manage", schema: terminateContractSchema, input }, ({ user, supabase }, _raw, parsed) =>
    mutations.settleMoveOut(supabase, requireOwnerId(user), parsed).then(revalidate),
  );
}

export async function transferContractAction(input: unknown): Promise<ActionResult<TransferResult>> {
  return guardedAction({ capability: "contract.manage", schema: transferContractSchema, input }, ({ user, supabase }, _raw, parsed) =>
    mutations.transferContract(supabase, requireOwnerId(user), parsed).then(revalidate),
  );
}

/** What the meters of a vacant room should show now (a suggestion for "Chuyển phòng"; read-only). */
export async function roomMetersAction(input: unknown): Promise<ActionResult<Partial<Record<"electricity" | "water", number>>>> {
  const user = await getSessionUser();
  if (!user) return fail("UNAUTHENTICATED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
  if (!can(user.roles, "contract.manage") || !user.ownerId) return fail("FORBIDDEN", "Bạn không có quyền thực hiện thao tác này.");
  const parsed = z.object({ roomId: z.uuid() }).safeParse(input);
  if (!parsed.success) return fail("VALIDATION_ERROR", "Phòng không hợp lệ.");
  if (isDemoMode()) return ok(await demoRoomMeters(user.ownerId, parsed.data.roomId));
  const supabase = await createSupabaseServerClient();
  if (!supabase) return fail("NOT_CONFIGURED", "Hệ thống chưa kết nối cơ sở dữ liệu.");
  return mutations.roomMeters(supabase, user.ownerId, parsed.data);
}

export async function addContractTenantAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardedAction({ capability: "contract.manage", schema: contractTenantChangeSchema, input }, ({ user, supabase }, _raw, parsed) =>
    mutations.addContractTenant(supabase, requireOwnerId(user), parsed).then(revalidate),
  );
}

export async function endContractTenantAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardedAction({ capability: "contract.manage", schema: contractTenantChangeSchema, input }, ({ user, supabase }, _raw, parsed) =>
    mutations.endContractTenant(supabase, requireOwnerId(user), parsed).then(revalidate),
  );
}

async function demoRoomMeters(ownerId: string, roomId: string) {
  const room = await (await getDataSource()).getRoom(ownerId, roomId);
  const readings = [...(room?.recentReadings ?? [])].sort((a, b) => b.period.localeCompare(a.period));
  const out: Partial<Record<"electricity" | "water", number>> = {};
  for (const type of ["electricity", "water"] as const) {
    const last = readings.find((r) => r.utility_type === type);
    if (last) out[type] = Number(last.current_value);
  }
  return out;
}
