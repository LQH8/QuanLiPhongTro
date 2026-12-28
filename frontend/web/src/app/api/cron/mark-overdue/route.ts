import { NextResponse } from "next/server";
import { serverEnv } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { bearerMatches, errorResponse } from "@/lib/server/http";
import { recordCronRun } from "@/lib/server/cron-runs";
import { dispatchPush, pushConfig } from "@/lib/server/push";

/**
 * Daily job (Vercel Cron, see vercel.json — sends `Authorization: Bearer <CRON_SECRET>`). All steps are idempotent:
 *  1. activate_started_contracts — rooms booked ahead ('reserved') become 'occupied' once the contract has started,
 *     so they show up for meter readings and are billed for điện/nước (migration 20261225000200 §2; skipped if absent)
 *  2. purge_old_viewing_requests — visitors' names / phones older than 180 days are erased (migration 20261229000100)
 *  3. mark_overdue_invoices — issued / partially paid invoices past their due date become 'overdue'
 *  4. remind_due_invoices — in-app reminder to everyone in the room, once per invoice (migration 20261231000200)
 *  5. send-push — pushes that are still waiting (migration 20270101000100); normally sent within seconds
 */
export async function GET(request: Request) {
  const env = serverEnv();
  if (!env.CRON_SECRET) return errorResponse(503, "NOT_CONFIGURED", "Cron is not configured");
  if (!bearerMatches(request.headers.get("authorization"), env.CRON_SECRET)) {
    return errorResponse(401, "UNAUTHENTICATED", "Invalid cron secret");
  }
  const admin = createSupabaseAdminClient();
  if (!admin) return errorResponse(503, "NOT_CONFIGURED", "Database is not configured");

  // Each run is logged to cron_runs (status, rows, error code) for /admin/monitoring.
  // Steps 1–2 never block step 3: a database without the newer function only logs the failed step.
  await recordCronRun<null>(admin, "activate-contracts", async () => {
    const { data, error } = await admin.rpc("activate_started_contracts");
    if (error) {
      console.error("[cron] activate_started_contracts failed", error.code);
      return { ok: false, error: error.code || "RPC_FAILED", value: null };
    }
    return { ok: true, rows: typeof data === "number" ? data : null, value: null };
  });
  await recordCronRun<null>(admin, "purge-viewing-requests", async () => {
    const { data, error } = await admin.rpc("purge_old_viewing_requests");
    if (error) {
      console.error("[cron] purge_old_viewing_requests failed", error.code);
      return { ok: false, error: error.code || "RPC_FAILED", value: null };
    }
    return { ok: true, rows: typeof data === "number" ? data : null, value: null };
  });
  const response = await recordCronRun<Response>(admin, "mark-overdue", async () => {
    const { data, error } = await admin.rpc("mark_overdue_invoices");
    if (error) {
      console.error("[cron] mark_overdue_invoices failed", error.code);
      return { ok: false, error: error.code || "RPC_FAILED", value: errorResponse(500, "INTERNAL_ERROR", "Job failed") };
    }
    const rows = typeof data === "number" ? data : null;
    return { ok: true, rows, value: NextResponse.json({ ok: true, updated: data ?? null }, { headers: { "Cache-Control": "no-store" } }) };
  });
  // after step 3, so an invoice that became overdue today gets the "quá hạn" reminder
  await recordCronRun<null>(admin, "remind-due-invoices", async () => {
    const { data, error } = await admin.rpc("remind_due_invoices");
    if (error) {
      console.error("[cron] remind_due_invoices failed", error.code);
      return { ok: false, error: error.code || "RPC_FAILED", value: null };
    }
    return { ok: true, rows: typeof data === "number" ? data : null, value: null };
  });
  const push = pushConfig();
  if (push) {
    await recordCronRun<null>(admin, "send-push", async () => {
      const { sent, error } = await dispatchPush(admin, push);
      if (error) console.error("[cron] send-push failed", error);
      return error ? { ok: false, error, value: null } : { ok: true, rows: sent, value: null };
    });
  }
  return response;
}
