"use server";

import { revalidatePath } from "next/cache";
import { mutations } from "@smarthost/api-client";
import { bankAccountInputSchema, setupRatesSchema, setupServicesSchema } from "@smarthost/schemas";
import type { ActionResult } from "@smarthost/types";
import { guardedAction, requireOwnerId } from "./action";

/**
 * First-run setup (/onboarding/setup steps 3–4). The page requires settings.manage (OWNER); the DB functions check the
 * owner again (rates/services: OWNER or MANAGER of p_owner_id, bank account: OWNER only). ownerId comes from the session.
 */
const PATHS = ["/onboarding/setup", "/dashboard/settings", "/dashboard"];
const refresh = <T>(r: ActionResult<T>) => {
  if (r.ok) PATHS.forEach((p) => revalidatePath(p));
  return r;
};

export async function saveUtilityRatesAction(input: unknown): Promise<ActionResult<{ ids: string[] }>> {
  return guardedAction({ capability: "settings.manage", schema: setupRatesSchema, input }, async ({ user, supabase }, raw) =>
    refresh(await mutations.saveUtilityRates(supabase, requireOwnerId(user), raw)),
  );
}

export async function saveServicesAction(input: unknown): Promise<ActionResult<{ count: number }>> {
  return guardedAction({ capability: "settings.manage", schema: setupServicesSchema, input }, async ({ user, supabase }, raw) =>
    refresh(await mutations.saveServices(supabase, requireOwnerId(user), raw)),
  );
}

/** Receiving account (OWNER only — a manager can never redirect where rent is paid). */
export async function saveBankAccountAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardedAction(
    { capability: (u) => u.roles.includes("OWNER"), schema: bankAccountInputSchema, input },
    async ({ user, supabase }, raw) => refresh(await mutations.saveBankAccount(supabase, requireOwnerId(user), raw)),
  );
}
