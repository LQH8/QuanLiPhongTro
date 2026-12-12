"use server";

import { revalidatePath } from "next/cache";
import { mutations } from "@smarthost/api-client";
import { invitationAcceptSchema } from "@smarthost/schemas";
import type { ActionResult } from "@smarthost/types";
import { guardedAction } from "./action";

/**
 * The signed-in invitee accepts ONE invitation (tenant link or employee role). The DB functions check that the
 * invitation is pending, not expired and addressed to the caller's CONFIRMED email — one error for every mismatch.
 * Returns where to go next; the new role is picked up from the session context on the next request.
 */
export async function acceptInvitationAction(input: unknown): Promise<ActionResult<{ next: "/portal" | "/dashboard" }>> {
  return guardedAction({ capability: () => true, schema: invitationAcceptSchema, input }, async ({ supabase }, _raw, parsed) => {
    if (parsed.kind === "tenant") {
      const r = await mutations.acceptTenantInvitation(supabase, parsed.invitationId);
      if (!r.ok) return r;
    } else {
      const r = await mutations.acceptEmployeeInvite(supabase, parsed.invitationId);
      if (!r.ok) return r;
    }
    revalidatePath("/", "layout");
    return { ok: true, data: { next: parsed.kind === "tenant" ? "/portal" : "/dashboard" } };
  });
}
