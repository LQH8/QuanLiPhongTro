"use server";

import { revalidatePath } from "next/cache";
import { mutations } from "@smarthost/api-client";
import { ownerLockSchema, ownerPlanSchema, reviewVerificationSchema, subscriptionPlanInputSchema, subscriptionPlanUpdateSchema } from "@smarthost/schemas";
import type { ActionResult } from "@smarthost/types";
import { guardedAction } from "./action";

export async function reviewVerificationAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardedAction(
    { capability: "admin.manage", schema: reviewVerificationSchema, input },
    async ({ supabase }, _raw, parsed) => {
      const result = await mutations.reviewOwnerVerification(supabase, parsed);
      if (result.ok) ["/admin/verifications", "/admin/owners", "/admin/audit-logs", "/admin"].forEach((p) => revalidatePath(p));
      return result;
    },
  );
}

/**
 * Lock / unlock a landlord account (SUPER_ADMIN). Session-bound client: admin_set_owner_lock() re-checks SUPER_ADMIN,
 * requires the reason and writes audit_logs. Nothing is deleted. Takes effect on the owner's and employees' next request.
 */
export async function setOwnerLockAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardedAction({ capability: "admin.manage", schema: ownerLockSchema, input }, async ({ supabase }, raw) => {
    const result = await mutations.setOwnerLock(supabase, raw);
    if (result.ok) {
      revalidatePath("/admin/owners");
      revalidatePath("/admin");
    }
    return result;
  });
}

/** Assign a plan to a landlord by hand (SUPER_ADMIN; admin_set_owner_plan() re-checks, audits and notifies the owner). */
export async function setOwnerPlanAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardedAction({ capability: "admin.manage", schema: ownerPlanSchema, input }, async ({ supabase }, raw) => {
    const result = await mutations.setOwnerPlan(supabase, raw);
    if (result.ok) ["/admin/owners", "/admin/plans", "/admin"].forEach((p) => revalidatePath(p));
    return result;
  });
}

/** Create a subscription plan (SUPER_ADMIN; RLS plans_admin_insert; audit trigger). */
export async function createPlanAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardedAction({ capability: "admin.manage", schema: subscriptionPlanInputSchema, input }, async ({ supabase }, raw) => {
    const result = await mutations.createSubscriptionPlan(supabase, raw);
    if (result.ok) revalidatePath("/admin/plans");
    return result;
  });
}

/** Edit a subscription plan's price / limits / AI quota (code is fixed). SUPER_ADMIN; RLS plans_admin_update; audit trigger. */
export async function updatePlanAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardedAction({ capability: "admin.manage", schema: subscriptionPlanUpdateSchema, input }, async ({ supabase }, raw) => {
    const result = await mutations.updateSubscriptionPlan(supabase, raw);
    if (result.ok) revalidatePath("/admin/plans");
    return result;
  });
}
