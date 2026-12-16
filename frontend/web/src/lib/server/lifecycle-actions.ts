"use server";

import { revalidatePath } from "next/cache";
import { mutations } from "@smarthost/api-client";
import { contractRequestResponseSchema, employeeLockSchema, renewContractSchema } from "@smarthost/schemas";
import type { ActionResult } from "@smarthost/types";
import { guardedAction, requireOwnerId } from "./action";

/** Gia hạn hợp đồng in place (renew_rental_contract: OWNER/MANAGER, active contracts only, audited). */
export async function renewContractAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardedAction({ capability: "contract.manage", schema: renewContractSchema, input }, async ({ user, supabase }, raw) => {
    const r = await mutations.renewContract(supabase, requireOwnerId(user), raw);
    if (r.ok) for (const p of ["/dashboard/contracts", "/dashboard/rooms", "/dashboard/tenants", "/dashboard"]) revalidatePath(p);
    return r;
  });
}

/**
 * Khóa / mở khóa tài khoản nhân viên — OWNER only (capability employee.manage; set_employee_locked re-checks OWNER).
 * A locked employee loses every RLS scope of this owner from the next request.
 */
export async function setEmployeeLockedAction(input: unknown): Promise<ActionResult<{ status: string }>> {
  return guardedAction({ capability: "employee.manage", schema: employeeLockSchema, input }, async ({ user, supabase }, raw) => {
    const r = await mutations.setEmployeeLocked(supabase, requireOwnerId(user), raw);
    if (r.ok) revalidatePath("/dashboard/employees");
    return r;
  });
}

/**
 * Trả lời yêu cầu gia hạn / báo chuyển đi của người thuê — OWNER/MANAGER (capability contract.manage;
 * respond_contract_request re-checks the caller manages that owner and that the request is still pending).
 * Accepting does not change the contract by itself: the owner renews / ends it with the existing flows.
 */
export async function respondContractRequestAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardedAction({ capability: "contract.manage", schema: contractRequestResponseSchema, input }, async ({ supabase }, raw) => {
    const r = await mutations.respondContractRequest(supabase, raw);
    if (r.ok) for (const p of ["/dashboard/contracts", "/dashboard"]) revalidatePath(p);
    return r;
  });
}
