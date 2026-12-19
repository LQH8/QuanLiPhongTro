import { NextResponse } from "next/server";
import { serverEnv } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { bearerMatches, errorResponse } from "@/lib/server/http";
import { recordCronRun } from "@/lib/server/cron-runs";

/** Daily job (Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`). Idempotent: DB function only moves due invoices. */
export async function GET(request: Request) {
  const env = serverEnv();
  if (!env.CRON_SECRET) return errorResponse(503, "NOT_CONFIGURED", "Cron is not configured");
  if (!bearerMatches(request.headers.get("authorization"), env.CRON_SECRET)) {
    return errorResponse(401, "UNAUTHENTICATED", "Invalid cron secret");
  }
  const admin = createSupabaseAdminClient();
  if (!admin) return errorResponse(503, "NOT_CONFIGURED", "Database is not configured");

  // Each run is logged to cron_runs (status, rows, error code) for /admin/monitoring.
  return recordCronRun<Response>(admin, "mark-overdue", async () => {
    const { data, error } = await admin.rpc("mark_overdue_invoices");
    if (error) {
      console.error("[cron] mark_overdue_invoices failed", error.code);
      return { ok: false, error: error.code || "RPC_FAILED", value: errorResponse(500, "INTERNAL_ERROR", "Job failed") };
    }
    const rows = typeof data === "number" ? data : null;
    return { ok: true, rows, value: NextResponse.json({ ok: true, updated: data ?? null }, { headers: { "Cache-Control": "no-store" } }) };
  });
}
