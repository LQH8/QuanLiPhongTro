"use server";

import { revalidatePath } from "next/cache";
import { mutations } from "@smarthost/api-client";
import { dismissWebhookEventSchema, matchWebhookEventSchema } from "@smarthost/schemas";
import type { ActionResult } from "@smarthost/types";
import { guardedAction, requireOwnerId } from "./action";

/**
 * Manual matching of SePay transfers (OWNER/MANAGER — capability payment.record; the DB function re-checks the role and
 * that event and invoice belong to the same owner). The client sends only ids + a note: the amount comes from the stored
 * bank event and paid_amount changes inside the database (apply_payment core), never from this request.
 */
export async function matchWebhookEventAction(input: unknown): Promise<ActionResult<{ paymentId: string; appliedAmount: number }>> {
  return guardedAction({ capability: "payment.record", schema: matchWebhookEventSchema, input }, async ({ user, supabase }, raw, parsed) => {
    const r = await mutations.matchWebhookEvent(supabase, requireOwnerId(user), raw);
    if (r.ok) for (const p of ["/dashboard/payments", "/dashboard/invoices", `/dashboard/invoices/${parsed.invoiceId}`, "/dashboard"]) revalidatePath(p);
    return r;
  });
}

/** "Không phải tiền phòng": mark the transfer ignored (reason required, audited; no money moves). */
export async function dismissWebhookEventAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardedAction({ capability: "payment.record", schema: dismissWebhookEventSchema, input }, async ({ user, supabase }, raw) => {
    const r = await mutations.dismissWebhookEvent(supabase, requireOwnerId(user), raw);
    if (r.ok) revalidatePath("/dashboard/payments");
    return r;
  });
}
