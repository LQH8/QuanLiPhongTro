"use server";

import { revalidatePath } from "next/cache";
import { mutations } from "@smarthost/api-client";
import { contractRequestResponseSchema, employeeLockSchema } from "@smarthost/schemas";
import type { ActionResult } from "@smarthost/types";
import { guardedAction, requireOwnerId } from "./action";

/**
 * Khóa / mở khóa tài khoản nhân viên — OWNER only (capability employee.manage; set_employee_locked re-checks OWNER).
 * A locked employee loses every RLS scope of this owner from the next request.
 */
export async function setEmployeeLockedAction(input: unknown): Promise<ActionResult<{ status: string }>> {
  return guardedAction({ capability: "employee.manage", schema: employeeLockSchema, input }, async ({ user, supabase }, raw) => {
    const r = await mutations.setEmployeeLocked(supabase, requireOwnerId(user), raw);
    if (r.ok) ["/dashboard/employees", "/dashboard/maintenance", "/dashboard"].forEach((p) => revalidatePath(p));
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
