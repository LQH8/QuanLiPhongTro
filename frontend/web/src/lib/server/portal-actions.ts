"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { mutations } from "@smarthost/api-client";
import { can } from "@smarthost/shared";
import { maintenanceRequestInputSchema } from "@smarthost/schemas";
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
