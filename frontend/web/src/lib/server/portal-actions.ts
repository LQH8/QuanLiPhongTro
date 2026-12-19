"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { mutations } from "@smarthost/api-client";
import { can } from "@smarthost/shared";
import { contractRequestInputSchema, maintenanceRatingSchema, maintenanceRequestInputSchema } from "@smarthost/schemas";
import type { ActionResult } from "@smarthost/types";
import { guardedAction } from "./action";

type Id = { id: string };

/** Tenant or owner-side staff. owner_id is derived from the room inside the DB, not from input. */
export async function createMaintenanceRequestAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction(
    { capability: (u) => u.roles.includes("TENANT") || can(u.roles, "maintenance.manage"), schema: maintenanceRequestInputSchema, input },
    async ({ supabase }, raw) => {
      const result = await mutations.createMaintenanceRequest(supabase, raw);
      if (result.ok) {
        revalidatePath("/portal/maintenance");
        revalidatePath("/dashboard/maintenance");
      }
      return result;
    },
  );
}

export async function markNotificationReadAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction(
    { capability: () => true, schema: z.object({ notificationId: z.string().uuid() }), input },
    async ({ supabase }, _raw, parsed) => {
      const result = await mutations.markNotificationRead(supabase, parsed.notificationId);
      if (result.ok) revalidatePath("/portal/notifications");
      return result;
    },
  );
}

const isTenant = (u: { roles: readonly string[] }) => u.roles.includes("TENANT");

/**
 * Renter: "Yêu cầu gia hạn" / "Báo chuyển đi". The DB function checks the caller currently lives under that contract
 * (else NOT_FOUND) and derives owner + tenant from the login; the owner gets a notification.
 */
export async function createContractRequestAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: isTenant, schema: contractRequestInputSchema, input }, async ({ supabase }, raw) => {
    const result = await mutations.createContractRequest(supabase, raw);
    if (result.ok) revalidatePath("/portal/contract");
    return result;
  });
}

/** Renter rates a finished repair once (1–5 stars). Only the request's own renter — enforced in the DB function. */
export async function rateMaintenanceAction(input: unknown): Promise<ActionResult<Id>> {
  return guardedAction({ capability: isTenant, schema: maintenanceRatingSchema, input }, async ({ supabase }, raw) => {
    const result = await mutations.rateMaintenanceRequest(supabase, raw);
    if (result.ok) {
      revalidatePath("/portal/maintenance");
      revalidatePath("/dashboard/maintenance");
    }
    return result;
  });
}
